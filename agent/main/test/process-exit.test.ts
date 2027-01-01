import { execFileSync } from 'node:child_process';
import * as Fs from 'node:fs';
import * as Os from 'node:os';
import * as Path from 'node:path';
import { EventEmitter } from 'node:events';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import BrowserProcess from '../lib/BrowserProcess';

function fixture() {
  const child = Object.assign(new EventEmitter(), {
    pid: 123,
    exitCode: null,
    signalCode: null,
    killed: false,
    kill: vi.fn(() => true),
    unref: vi.fn(),
    stdio: [],
  });
  const transport = {
    isClosed: false,
    onCloseFns: [vi.fn()],
    close() {
      this.isClosed = true;
    },
    send: vi.fn(),
  };
  const browser = Object.assign(Object.create(BrowserProcess.prototype), {
    launchedProcess: child,
    browserEngine: { name: 'test' },
    transport,
    isProcessFunctionalPromise: { isResolved: true, resolved: true },
    close: vi.fn(),
    exited: new Resolvable(),
    processKilled: false,
    emit: vi.fn(),
    removeAllListeners: vi.fn(),
    cleanDataDir: vi.fn(),
  });
  child.once('exit', browser.onChildProcessExit.bind(browser));
  child.on('exit', (code, signal) => {
    if (code !== undefined) browser.exited.resolve({ code, signal });
  });
  return { child, transport, browser };
}
test.skipIf(process.platform === 'win32')(
  'forced close waits for the actual exit before cleanup',
  async () => {
    const { child, browser } = fixture();
    const done = vi.fn();
    const closing = browser.killChildProcess().then(done);
    await new Promise(setImmediate);
    expect(child.kill).toHaveBeenCalledOnce();
    expect(browser.cleanDataDir).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
    child.emit('exit', null, 'SIGKILL');
    await closing;
    expect(done).toHaveBeenCalledOnce();
    expect(browser.cleanDataDir).toHaveBeenCalledOnce();
    expect(child.unref).toHaveBeenCalledOnce();
  },
);
test.each([true, false])(
  'exit releases listeners even if shutdown closed the transport first (%s)',
  explicit => {
    const { child, browser, transport } = fixture();
    const listener = transport.onCloseFns[0];
    if (explicit) browser.gracefulCloseBrowser();
    child.emit('exit', 0, null);
    expect(transport.isClosed).toBe(true);
    expect(listener).toHaveBeenCalledOnce();
    expect(browser.cleanDataDir).toHaveBeenCalledOnce();
  },
);

test.skipIf(process.platform === 'win32')(
  'late exit still performs cleanup after timeout',
  async () => {
    vi.useFakeTimers();
    try {
      const { browser, child } = fixture();
      const failure = expect(browser.killChildProcess()).rejects.toThrow('Timed out');
      await vi.advanceTimersByTimeAsync(5000);
      await failure;
      expect(browser.cleanDataDir).not.toHaveBeenCalled();
      expect(child.unref).toHaveBeenCalledOnce();
      child.emit('exit', null, 'SIGKILL');
      expect(browser.cleanDataDir).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  },
);

test.skipIf(process.platform === 'win32')('only signals a group owned by this launch', () => {
  const { child, browser } = fixture();
  const kill = vi.spyOn(process, 'kill').mockReturnValue(true);
  try {
    browser.processGroupId = child.pid;
    expect(browser.signalProcessTree()).toBe(true);
    expect(kill).toHaveBeenCalledWith(-child.pid, 'SIGKILL');
    expect(child.kill).not.toHaveBeenCalled();
    kill.mockImplementationOnce(() => {
      throw new Error('gone');
    });
    browser.signalProcessTree();
    expect(child.kill).toHaveBeenCalledWith('SIGKILL');
    child.emit('exit', 0, null);
    browser.signalProcessTree();
    expect(kill).toHaveBeenCalledTimes(2);
  } finally {
    kill.mockRestore();
  }
});

test.skipIf(process.platform === 'win32')(
  'explicit process exit cleans every owned temporary profile',
  () => {
    const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-exit-'));
    try {
      execFileSync(
        process.execPath,
        [
          '-e',
          `
      const BrowserProcess = require(process.argv[1]).default;
      const path = require('node:path');
      const engine = { name:'fixture', executablePath:process.execPath, launchArguments:['-e','setTimeout(() => {}, 5000)'] };
      for (const name of ['one','two']) new BrowserProcess(engine, undefined, path.join(process.argv[2], name));
      process.exit(0);
    `,
          require.resolve('../lib/BrowserProcess'),
          dir,
        ],
        { timeout: 10000 },
      );
      expect(Fs.readdirSync(dir)).toEqual([]);
    } finally {
      Fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);

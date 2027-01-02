import { BrowserUtils } from '@stag-org/unblocked-agent-testing/index';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import env from '../env';
import { Browser, Pool } from '../index';
import IConnectionTransport from '../interfaces/IConnectionTransport';

test('reusing a running browser engine does not reuse its temporary profile', () => {
  for (const engine of [
    BrowserUtils.defaultBrowserEngine,
    { ...BrowserUtils.defaultBrowserEngine, launchArguments: [] },
  ]) {
    const first = new Browser(engine);
    const second = new Browser(first.engine);
    expect(second.engine.userDataDir).not.toBe(first.engine.userDataDir);
    expect(second.engine.launchArguments).not.toContain(
      `--user-data-dir=${first.engine.userDataDir}`,
    );
    expect(second.isEqualEngine(first.engine)).toBe(true);
  }
});

test('failed connect rejects concurrent waiters and disposes the partial connection', async () => {
  const browser = new Browser(BrowserUtils.defaultBrowserEngine);
  const transport: IConnectionTransport = {
    isClosed: false,
    onCloseFns: [],
    send(body) {
      const { id } = JSON.parse(body);
      queueMicrotask(() =>
        this.onMessageFn?.(JSON.stringify({ id, error: { message: 'version failed' } })),
      );
      return true;
    },
    close() {
      this.isClosed = true;
    },
  };
  const closed = vi.fn();
  browser.on('close', closed);
  const results = await Promise.allSettled([
    browser.connect(transport),
    browser.connect(transport),
    browser.launchPromise.promise,
  ]);
  for (const result of results) {
    expect(result.status).toBe('rejected');
    if (result.status === 'rejected') expect(result.reason.message).toContain('version failed');
  }
  expect(transport.isClosed).toBe(true);
  expect(closed).toHaveBeenCalledTimes(1);
});

test('context errors still release every browser resource exactly once', async () => {
  const browser = new Browser(BrowserUtils.defaultBrowserEngine);
  const failure = new Error('context failed');
  const cleanup: string[] = [];
  Object.assign(browser, {
    isLaunchStarted: true,
    browserContextsById: new Map([
      [
        'a',
        {
          close: async () => {
            throw failure;
          },
        },
      ],
      [
        'b',
        {
          close: async () => {
            cleanup.push('other');
          },
        },
      ],
    ]),
    process: {
      close: async () => {
        cleanup.push('process');
        throw new Error('process failed');
      },
    },
    connection: { dispose: () => cleanup.push('connection') },
    releaseVirtualDisplay: async () => {
      cleanup.push('display');
    },
  });
  browser.launchPromise.resolve();
  expect(await Promise.all([browser.close(), browser.close()])).toEqual([failure, failure]);
  expect(cleanup).toEqual(['other', 'process', 'connection', 'display']);
});

test('a caller profile survives shutdown and an owned temporary profile is removed', async () => {
  const userDataDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-test-profile-'));
  const marker = Path.join(userDataDir, 'marker');
  Fs.writeFileSync(marker, 'keep');
  const explicit = new Browser({
    ...BrowserUtils.defaultBrowserEngine,
    launchArguments: [],
    userDataDir,
  });
  const owned = new Browser(BrowserUtils.defaultBrowserEngine);
  try {
    expect(explicit.engine.launchArguments).toContain(`--user-data-dir=${userDataDir}`);
    await explicit.launch();
    await explicit.close();
    expect(Fs.readFileSync(marker, 'utf8')).toBe('keep');
    await owned.launch();
    expect(Fs.existsSync(owned.engine.userDataDir!)).toBe(true);
    await owned.close();
    expect(Fs.existsSync(owned.engine.userDataDir!)).toBe(false);
  } finally {
    await Promise.all([explicit.close(), owned.close()]);
    Fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}, 30000);

test('a restarted pool creates browsers and keeps default contexts separate', async () => {
  const pool = new Pool({ ...BrowserUtils.newPoolOptions, maxConcurrentAgentsPerBrowser: 3 });
  await pool.start();
  await pool.close();
  await pool.start();
  try {
    const acquire = (id: string) =>
      pool.getBrowser(
        BrowserUtils.defaultBrowserEngine,
        id,
        {},
        { disableMitm: true, disableIncognito: true },
      );
    const a = await acquire('a');
    const b = await acquire('b');
    expect(a.id).not.toBe(b.id);
  } finally {
    await pool.close();
  }
}, 30000);

test('pool config is applied and the current context receives the creation hook', async () => {
  const pluginConfigs = { sample: { enabled: true } } as any;
  const pool = new Pool({ ...BrowserUtils.newPoolOptions, pluginConfigs });
  try {
    expect(pool.pluginConfigs).toEqual(pluginConfigs);
    const first = vi.fn();
    const current = vi.fn();
    const browser = await pool.getBrowser(
      BrowserUtils.defaultBrowserEngine,
      'one',
      { onNewBrowserContext: first },
      { disableMitm: true },
    );
    const context = await browser.newContext({ hooks: { onNewBrowserContext: current } as any });
    expect(current).toHaveBeenCalledWith(context);
    expect(first).not.toHaveBeenCalled();
    await context.close();
    const done = browser.close();
    expect(browser.canReuse).toBe(false);
    await done;
  } finally {
    await pool.close();
  }
});

test('disabling interception in the environment restores certificate checks on reuse', () => {
  const previous = env.disableMitm;
  try {
    env.disableMitm = true;
    const engine = {
      ...BrowserUtils.defaultBrowserEngine,
      launchArguments: ['--ignore-certificate-errors'],
    };
    const browser = new Browser(engine, undefined, { disableMitm: false });
    expect(browser.engine.launchArguments).not.toContain('--ignore-certificate-errors');
    expect(engine.launchArguments).toContain('--ignore-certificate-errors');
  } finally {
    env.disableMitm = previous;
  }
});

test.each([true, false])(
  'the transport matches the configured port mode %s',
  useRemoteDebuggingPort => {
    const engine = {
      ...BrowserUtils.defaultBrowserEngine,
      useRemoteDebuggingPort: !useRemoteDebuggingPort,
      launchArguments: [
        useRemoteDebuggingPort ? '--remote-debugging-pipe' : '--remote-debugging-port=0',
      ],
    };
    const browser = new Browser(engine, undefined, { useRemoteDebuggingPort });
    expect(browser.engine.useRemoteDebuggingPort).toBe(useRemoteDebuggingPort);
    expect(
      browser.engine.launchArguments.filter(arg => arg.startsWith('--remote-debugging-')),
    ).toEqual([useRemoteDebuggingPort ? '--remote-debugging-port=0' : '--remote-debugging-pipe']);
  },
);

test('default contexts apply the configured route without exposing credentials in launch arguments', async () => {
  const pool = new Pool(BrowserUtils.newPoolOptions);
  const engine = BrowserUtils.defaultBrowserEngine;
  const original = [...engine.launchArguments];
  const upstreamProxyUrl = 'http://test%40local:fixture%2521@127.0.0.1:8123';
  const agent = pool.createAgent({
    options: { disableMitm: true, disableIncognito: true, upstreamProxyUrl },
  });
  try {
    const browser = await pool.getBrowser(
      engine,
      agent.id,
      { profile: { upstreamProxyUrl } },
      { disableMitm: true, disableIncognito: true },
    );
    expect(browser.engine.launchArguments.filter(arg => arg.startsWith('--proxy-server='))).toEqual(
      ['--proxy-server=http://127.0.0.1:8123'],
    );
    expect(engine.launchArguments).toEqual(original);
    expect(agent['proxyConnectionInfo']).toEqual({
      address: 'http://127.0.0.1:8123',
      username: 'test@local',
      password: 'fixture%21',
    });
  } finally {
    await agent.close();
    await pool.close();
  }
});

import { BrowserUtils } from '@stag-org/unblocked-agent-testing/index';
import { EventEmitter } from 'node:events';
import IConnectionTransport from '../interfaces/IConnectionTransport';
import Browser from '../lib/Browser';
import BrowserProcessModule = require('../lib/BrowserProcess');

test('a launch retry keeps the browser registered until the successful connection closes', async () => {
  const attempts: Attempt[] = [];
  class Attempt extends EventEmitter {
    public readonly launchStderr: string[] = [];
    public readonly isProcessFunctionalPromise = Promise.resolve(true);
    public readonly exited = { promise: Promise.resolve({ signal: 'SIGABRT', code: null }) };
    public readonly transport: IConnectionTransport = {
      isClosed: false,
      onCloseFns: [],
      send(body) {
        if (!body) return true;
        const { id, method } = JSON.parse(body);
        const result =
          method === 'Browser.getVersion' ? { product: 'Chrome/150.0' } : { gpu: { devices: [] } };
        queueMicrotask(() => this.onMessageFn?.(JSON.stringify({ id, result })));
        return true;
      },
      close() {
        if (this.isClosed) return;
        this.isClosed = true;
        for (const fn of this.onCloseFns) fn();
      },
    };
    constructor() {
      super();
      attempts.push(this);
    }
    public async close() {
      this.transport.close();
    }
  }
  const make = vi.spyOn(BrowserProcessModule, 'default').mockImplementation(Attempt as any);
  const browser = new Browser(
    {
      ...BrowserUtils.defaultBrowserEngine,
      executablePath: 'stub',
      launchArguments: [],
    },
    undefined,
    { displayMode: 'headless' },
  );
  expect(browser.engine.isVirtualDisplay).toBe(false);
  const closed = vi.fn();
  browser.on('close', closed);
  const load = vi.spyOn(browser as any, 'loadExtensions').mockImplementationOnce(async () => {
    attempts[0].transport.close();
    throw new Error('first attempt exited');
  });
  try {
    await browser.launch();
    expect(attempts).toHaveLength(2);
    expect(browser.isConnected()).toBe(true);
    expect(closed).not.toHaveBeenCalled();
    attempts[1].transport.close();
    expect(closed).toHaveBeenCalledTimes(1);
  } finally {
    await browser.close();
    load.mockRestore();
    make.mockRestore();
  }
});

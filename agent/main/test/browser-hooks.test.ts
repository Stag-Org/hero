import { BrowserUtils } from '@stag-org/unblocked-agent-testing/index';
import Browser from '../lib/Browser';
import Pool from '../lib/Pool';

afterEach(() => vi.restoreAllMocks());

test('a launch observes the completed hook before validating the engine', async () => {
  const stop = new Error('verified');
  const order: string[] = [];
  const browser = new Browser(BrowserUtils.defaultBrowserEngine, {
    async onNewBrowser() {
      await new Promise<void>(resolve => setImmediate(resolve));
      order.push('configured');
    },
  });
  Object.assign(browser.engine, {
    verifyLaunchable: async () => {
      order.push('verified');
      throw stop;
    },
  });
  await expect(browser.launch()).rejects.toBe(stop);
  await new Promise<void>(resolve => setImmediate(resolve));
  expect(order).toEqual(['configured', 'verified']);
});

test('a candidate with late launch arguments cannot match an unconfigured browser', async () => {
  const pool = new Pool();
  const launch = vi.spyOn(Browser.prototype, 'launch').mockImplementation(async function (
    this: Browser,
  ) {
    this.isLaunchStarted = true;
    this.launchPromise.resolve();
    return this;
  });
  vi.spyOn(Browser.prototype, 'canReuse', 'get').mockReturnValue(true);
  try {
    const first = await pool.getBrowser(
      BrowserUtils.defaultBrowserEngine,
      'a',
      {},
      { disableMitm: true },
    );
    const second = await pool.getBrowser(
      BrowserUtils.defaultBrowserEngine,
      'b',
      {
        async onNewBrowser(browser) {
          await new Promise<void>(resolve => setImmediate(resolve));
          browser.engine.launchArguments.push('--lang=it');
        },
      },
      { disableMitm: true },
    );
    expect(first).not.toBe(second);
    expect(second.engine.launchArguments).toContain('--lang=it');
    expect(launch).toHaveBeenCalledTimes(2);
  } finally {
    await pool.close();
  }
});

test('failed configuration rejects the reservation before any launch', async () => {
  const pool = new Pool();
  const failure = new Error('configuration failed');
  const launch = vi
    .spyOn(Browser.prototype, 'launch')
    .mockRejectedValue(new Error('unexpected launch'));
  const failed = Promise.reject(failure);
  void failed.catch(() => null);
  try {
    await expect(
      pool.getBrowser(
        BrowserUtils.defaultBrowserEngine,
        'a',
        { onNewBrowser: () => failed },
        { disableMitm: true },
      ),
    ).rejects.toThrow('configuration failed');
    expect(launch).not.toHaveBeenCalled();
    expect(pool.browsersById.size).toBe(0);
  } finally {
    await pool.close();
  }
});

import { BrowserUtils } from '@stag-org/unblocked-agent-testing/index';
import Browser from '../lib/Browser';
import IConnectionTransport from '../interfaces/IConnectionTransport';

async function connected(fail = '') {
  const browser = new Browser(BrowserUtils.defaultBrowserEngine);
  const commands: string[] = [];
  const transport: IConnectionTransport = {
    isClosed: false,
    onCloseFns: [],
    send(body) {
      const { id, method } = JSON.parse(body);
      commands.push(method);
      const response =
        method === fail
          ? { error: { message: 'setup failed' } }
          : {
              result:
                method === 'Target.createBrowserContext' ? { browserContextId: 'created' } : {},
            };
      queueMicrotask(() => this.onMessageFn?.(JSON.stringify({ id, ...response })));
      return true;
    },
    close() {
      this.isClosed = true;
    },
  };
  await browser.connect(transport);
  return { browser, commands };
}
test.each([false, true])(
  'relaunch cannot start during or after shutdown (finished %s)',
  async finished => {
    const { browser } = await connected();
    const verify = vi.fn(() => {
      throw new Error('unexpected launch');
    });
    Object.assign(browser.engine, { verifyLaunchable: verify });
    const done = browser.close();
    if (finished) await done;
    try {
      await expect(browser.launch()).rejects.toThrow('shut down');
      expect(verify).not.toHaveBeenCalled();
      expect(browser.isLaunchStarted).toBe(false);
    } finally {
      await done;
    }
  },
);

test.each([false, true])(
  'failed hook removes the new context and subscriptions (incognito %s)',
  async isIncognito => {
    const { browser, commands } = await connected();
    const error = new Error('hook failed');
    const hooks = {
      onNewBrowserContext: async () => {
        throw error;
      },
    };
    const before = browser.devtoolsSession.messageEvents.listenerCount('receive');
    try {
      for (let i = 0; i < 2; i += 1) {
        await expect(browser.newContext({ isIncognito, hooks: hooks as any })).rejects.toBe(error);
        expect(browser.browserContextsById.size).toBe(0);
        expect(browser.devtoolsSession.messageEvents.listenerCount('receive')).toBe(before);
      }
      expect(commands.filter(x => x === 'Target.disposeBrowserContext')).toHaveLength(
        isIncognito ? 2 : 0,
      );
      const fresh = await browser.newContext({ isIncognito });
      expect(browser.browserContextsById.size).toBe(1);
      await fresh.close();
    } finally {
      await browser.close();
    }
  },
);

test('failed context creation releases the protocol subscriptions before registration', async () => {
  const { browser, commands } = await connected('Target.createBrowserContext');
  const before = browser.devtoolsSession.messageEvents.listenerCount('receive');
  try {
    await expect(browser.newContext()).rejects.toThrow('setup failed');
    expect(browser.devtoolsSession.messageEvents.listenerCount('receive')).toBe(before);
    expect(commands).not.toContain('Target.disposeBrowserContext');
  } finally {
    await browser.close();
  }
});

import PageModule = require('../lib/Page');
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
                method === 'Target.createBrowserContext'
                  ? { browserContextId: 'created' }
                  : method === 'Target.createTarget'
                    ? { targetId: 'p' }
                    : {},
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
test('a late attach reply cannot register a waiter after shutdown', async () => {
  const { browser } = await connected();
  const context = await browser.newContext();
  let started!: () => void;
  let finish!: () => void;
  const attaching = new Promise<void>(resolve => {
    started = resolve;
  });
  const reply = new Promise<void>(resolve => {
    finish = resolve;
  });
  vi.spyOn(context, 'attachToTarget').mockImplementation(async () => {
    started();
    await reply;
  });
  const result = context.newPage().catch(error => error);
  try {
    await attaching;
    await context.close();
    finish();
    await new Promise<void>(resolve => setImmediate(resolve));
    expect((context as any).waitForPageAttachedById.size).toBe(0);
    await expect(result).resolves.toMatchObject({
      message: expect.stringMatching(/shutting down/),
    });
  } finally {
    for (const item of (context as any).waitForPageAttachedById.values())
      item.reject(new Error('cleanup'), true);
    await browser.close();
  }
});

test.each(['detached', 'failed', 'existing'])(
  'a %s tab cannot remain tracked during initialization',
  async mode => {
    const { browser, commands } = await connected();
    const context = await browser.newContext();
    const failure = new Error('hook rejected');
    const empty = vi.fn();
    context.on('all-pages-closed', empty);
    const make = vi.spyOn(PageModule, 'default').mockImplementation(
      class {
        public id = 'p';
        public targetId = 'p';
        public tabId = 1;
        public isReady = Promise.reject(failure);
        public didClose = vi.fn();
        public close = vi.fn();
        constructor() {
          context.trackPage(this as any);
        }
      } as any,
    );
    let finish!: () => void;
    const creating = new Promise<void>(resolve => {
      finish = resolve;
    });
    (context as any).creatingTargetPromises.push(creating);
    try {
      if (mode === 'failed') (context as any).createdTargetIds.add('p');
      const result = context.onPageAttached(browser.devtoolsSession, { targetId: 'p' } as any);
      if (mode === 'detached') context.onTargetDetached('p');
      finish();
      if (mode === 'detached') {
        await expect(result).rejects.toThrow(/closed/);
        expect(make).not.toHaveBeenCalled();
      } else {
        await expect(result).rejects.toBe(failure);
        expect(make).toHaveBeenCalledTimes(1);
        expect(commands.includes('Target.closeTarget')).toBe(mode === 'failed');
        expect(empty).toHaveBeenCalledTimes(1);
      }
      expect(context.pagesById.size).toBe(0);
      expect(context.pagesByTabId.size).toBe(0);
      expect(context.lastOpenedPage).toBeUndefined();
    } finally {
      make.mockRestore();
      await browser.close();
    }
  },
);

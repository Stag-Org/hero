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
async function setup() {
  const { browser } = await connected();
  const context = await browser.newContext();
  const empty = vi.fn();
  context.on('all-pages-closed', empty);
  function add(id: string) {
    const page = {
      id,
      tabId: context.pagesById.size + 1,
      isClosed: false,
      didClose: vi.fn(() => {
        page.isClosed = true;
      }),
      onTargetKilled: vi.fn(() => page.didClose()),
      close: async () => page.didClose(),
    };
    context.trackPage(page as any);
    context.lastOpenedPage = page as any;
    return page;
  }
  return { browser, context, empty, add };
}
test('a killed page leaves both indexes and emits the empty transition only once', async () => {
  const { browser, context, empty, add } = await setup();
  try {
    const page = add('a');
    context.targetKilled('a', 9);
    expect(page.onTargetKilled).toHaveBeenCalledWith(9);
    expect(context.pagesById.size).toBe(0);
    expect(context.pagesByTabId.size).toBe(0);
    expect(empty).toHaveBeenCalledTimes(1);
    context.targetDestroyed('a');
    context.onTargetDetached('a');
    expect(empty).toHaveBeenCalledTimes(1);
  } finally {
    await browser.close();
  }
});

test('closing the newest page falls back to the latest remaining live page', async () => {
  const { browser, context, add } = await setup();
  try {
    add('a');
    const b = add('b');
    add('c');
    context.onTargetDetached('c');
    expect(context.lastOpenedPage).toBe(b);
    context.targetDestroyed('a');
    expect(context.lastOpenedPage).toBe(b);
    context.targetDestroyed('b');
    expect(context.lastOpenedPage).toBeUndefined();
  } finally {
    await browser.close();
  }
});

test.each(['targetDestroyed', 'onTargetDetached'] as const)(
  '%s releases options, metadata and panel references once',
  async event => {
    const { browser, context } = await setup();
    try {
      const detached = vi.fn(async () => {});
      context.hooks.onDevtoolsPanelDetached = detached;
      context.onDevtoolsPanelAttached({} as any, { targetId: 'panel' } as any);
      context[event]('panel');
      expect(context.devtoolsSessionsById.size).toBe(0);
      expect(context.targetsById.size).toBe(0);
      context.onTargetDetached('panel');
      expect(detached).toHaveBeenCalledTimes(1);
      context.targetsById.set('frame', {} as any);
      context[event]('frame');
      expect(context.targetsById.size).toBe(0);
    } finally {
      await browser.close();
    }
  },
);

test('page initialization state does not accumulate after repeated destruction', async () => {
  const { browser, context } = await setup();
  try {
    for (let i = 0; i < 10; i += 1) {
      const id = 'p' + i;
      context.addPageInitializationOptions({ [id]: {} });
      (context as any).createdTargetIds.add(id);
      context.targetDestroyed(id);
    }
    expect((context as any).createdTargetIds.size).toBe(0);
    expect((context as any).pageOptionsByTargetId.size).toBe(0);
  } finally {
    await browser.close();
  }
});

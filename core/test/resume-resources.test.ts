import Tab from '../lib/Tab';
import { Helpers } from '@stag-org/hero-testing';
import Core, { Session } from '../index';

afterEach(Helpers.afterEach);
afterEach(() => vi.restoreAllMocks());
afterAll(Helpers.afterAll);

async function setup() {
  const core = new Core({ disableSessionPersistence: true });
  Helpers.onClose(core.close);
  await core.start();
  const connection = core.addConnection();
  const { sessionId } = await connection.createSession({ mode: 'browserless' });
  const session = Session.get(sessionId)!;
  return { session, connection, core };
}

test('a live resume replaces configured handlers on existing tabs and retains unrelated handlers', async () => {
  const { session } = await setup();
  const unrelated = { urls: ['https://example.test/other'], handlerFn: async () => true };
  const handlers = session.mitmRequestSession.interceptorHandlers;
  handlers.push(unrelated);
  const enable = vi.fn().mockResolvedValue(undefined);
  const tab = Object.assign(Object.create(Tab.prototype), {
    session,
    page: { setJavaScriptEnabled: enable },
  });
  session.tabsById.set(1, tab);
  try {
    await tab.setBlockedResourceTypes(['BlockFonts']);
    tab.setInterceptedResources([{ url: 'https://example.test/old' }]);
    const options = {
      blockedResourceTypes: ['BlockImages'],
      blockedResourceUrls: ['https://example.test/block'],
      interceptedResources: [{ url: 'https://example.test/new' }],
    };
    await (session as any).resume(options, true);
    await (session as any).resume(options, true);
    const block = handlers.find(x => !x.handlerFn)!;
    expect(block.types).toEqual(['Image']);
    expect(block.urls).toEqual(options.blockedResourceUrls);
    expect(handlers.filter(x => x.handlerFn).map(x => x.urls)).toEqual([
      unrelated.urls,
      ['https://example.test/new'],
    ]);
    await (session as any).resume({ interceptedResources: [] }, true);
    expect(handlers.filter(x => x.handlerFn)).toEqual([unrelated]);
    expect(block.types).toEqual(['Image']);
  } finally {
    session.tabsById.delete(1);
  }
});

import { BrowserCookieStore, MemoryCookieStore } from '../lib/DirectRequestCookies';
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

const url = new URL('https://example.test/page');
function browser() {
  const saved: string[] = [];
  const context = {
    addCookies: async (values: any[]) => {
      if (values.some(x => x.name === 'invalid')) throw new Error('Invalid cookie fields');
      saved.push(...values.map(x => x.name));
    },
    browser: {
      devtoolsSession: {
        send: async () => ({
          cookies: [
            { name: 'ordinary', value: 'one', secure: true, domain: 'example.test', path: '/' },
            {
              name: 'separate',
              value: 'two',
              secure: true,
              domain: 'example.test',
              path: '/',
              partitionKey: { topLevelSite: 'https://example.test' },
            },
          ],
        }),
      },
    },
  };
  return { store: new BrowserCookieStore(context as any), saved, context };
}
test('a browser rejection of one cookie does not lose valid siblings', async () => {
  const { store, saved } = browser();
  await store.storeSetCookies(url, ['first=1', 'invalid=2', 'last=3'], 'strict');
  expect(saved).toEqual(['first', 'last']);
});
test('unrelated browser failures still propagate', async () => {
  const { store, context } = browser();
  context.addCookies = async () => {
    throw new Error('disconnected');
  };
  await expect(store.storeSetCookies(url, ['valid=1'], 'strict')).rejects.toThrow('disconnected');
});
test('the browser store applies the same default Lax rule as memory on a cross-site fetch', async () => {
  const { store, saved } = browser();
  await store.storeSetCookies(url, ['implicit=1', 'explicit=2; SameSite=None; Secure'], 'none');
  expect(saved).toEqual(['explicit']);
});
test('cookies with a partition key are not treated as ordinary cookies', async () => {
  const { store } = browser();
  expect(await store.getCookieHeader(url, 'strict')).toBe('ordinary=one');
});
test('partitioned response fields are never stored without their partition', async () => {
  const { store, saved } = browser();
  const memory = new MemoryCookieStore();
  for (const jar of [store, memory])
    await jar.storeSetCookies(url, ['separate=2; Secure; SameSite=None; Partitioned'], 'strict');
  expect(saved).toEqual([]);
  expect(await memory.getCookies()).toHaveLength(0);
});
test('a top-level POST response can store a default Lax preference', async () => {
  let preference: string | undefined;
  const server = await Helpers.runHttpsServer((req, res) => {
    preference = req.headers.cookie;
    res.setHeader('Set-Cookie', 'display=compact; Secure');
    res.end('ok');
  });
  const { session } = await setup();
  await session.request(server.baseUrl, { method: 'POST', referrer: 'https://example.test/' });
  await session.request(server.baseUrl);
  expect(preference).toBe('display=compact');
});

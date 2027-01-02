import { createSession } from '@stag-org/hero-testing/helpers';
import { Helpers } from '@stag-org/hero-testing';
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);
async function restore(mixed = false) {
  const server = await Helpers.runKoaServer(true);
  server.get('/fixture', ctx => {
    ctx.body = '<body></body>';
  });
  const origin = server.baseUrl;
  const key = mixed ? origin.toUpperCase() : origin;
  const storage = {
    [key]: { localStorage: [['phase', 'initial']], sessionStorage: [], indexedDB: [] },
  };
  const { tab, session } = await createSession({ userProfile: { storage } });
  await tab.goto(origin + '/fixture');
  await tab.waitForLoad('DomContentLoaded');
  return { tab, session, origin };
}
test('the first page retains changes after leaving a restored origin', async () => {
  const { tab, session, origin } = await restore();
  expect(await tab.getJsValue('localStorage.phase', { world: 'main' })).toBe('initial');
  await tab.getJsValue("localStorage.phase='later'", { world: 'main' });
  const other = await Helpers.runKoaServer(true);
  other.get('/away', ctx => {
    ctx.body = '<body>away</body>';
  });
  await tab.goto(other.baseUrl + '/away');
  await tab.waitForLoad('DomContentLoaded');
  const profile = await session.exportUserProfile();
  expect(profile.storage![origin].localStorage).toEqual([['phase', 'later']]);
});
test('only the canonical origin is exported after a mixed case import', async () => {
  const { session, origin } = await restore(true);
  const profile = await session.exportUserProfile();
  expect(Object.keys(profile.storage!).filter(x => x.toLowerCase() === origin)).toEqual([origin]);
});

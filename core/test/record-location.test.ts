import { createSession } from '@stag-org/hero-testing/helpers';
import { Helpers } from '@stag-org/hero-testing';

afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);
async function openLocal() {
  const server = await Helpers.runKoaServer(true);
  server.get('/fixture', ctx => {
    ctx.body = '<body><p>before</p></body>';
  });
  const { tab } = await createSession();
  await tab.goto(server.baseUrl + '/fixture');
  await tab.waitForLoad('PaintingStable');
  await tab.flushDomChanges();
  return tab;
}
import { DomActionType } from '@stag-org/hero-interfaces/IDomChangeEvent';
test('two history transitions are recorded without a DOM mutation between them', async () => {
  const tab = await openLocal();
  await tab.getJsValue(
    `(()=>{
 history.pushState({},'', '/step1');
 history.replaceState({},'', '/step2');
 return true;
 })()`,
    { world: 'main' },
  );
  await tab.flushDomChanges();
  const paths = tab.session.db.domChanges
    .all()
    .filter(r => r.action === DomActionType.location)
    .map(r => new URL(r.textContent!).pathname);
  expect(paths.slice(-2)).toEqual(['/step1', '/step2']);
});
test('a later flush never postpones the observed navigation time', async () => {
  const tab = await openLocal();
  await tab.getJsValue("history.pushState({},'', '/changed'); true", { world: 'main' });
  const nav = tab.mainFrameEnvironment.navigations.top!;
  expect(nav.finalUrl).toContain('/changed');
  const start = nav.initiatedTime;
  await new Promise(r => setTimeout(r, 60));
  await tab.flushDomChanges();
  expect(nav.initiatedTime).toBe(start);
});

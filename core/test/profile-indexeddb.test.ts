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
  await tab.waitForLoad('DomContentLoaded');
  return tab;
}
test('export of a stale database name leaves the database deleted', async () => {
  const tab = await openLocal();
  const dbs = await tab.getJsValue(
    `(async()=>{
  await window.exportDomStorage(['gone']);
  return (await indexedDB.databases()).map(x=>x.name);
 })()`,
    { world: 'isolated' },
  );
  expect(dbs).not.toContain('gone');
});
test('deleted keys stay retired after export and restore, even with an empty store', async () => {
  const tab = await openLocal();
  const url = tab.page.mainFrame.url!;
  await tab.getJsValue(
    `new Promise((resolve,reject)=>{
 const req=indexedDB.open('orders',1);
 req.onupgradeneeded=()=>{
 for(const name of ['empty','kept']){
  const s=req.result.createObjectStore(name,{autoIncrement:true,keyPath:name==='kept'?'meta.key':null});
  for(let i=0;i<10;i++)s.add({});
  s.delete(IDBKeyRange.lowerBound(name==='kept'?2:1));
 }
 };
 req.onerror=()=>reject(req.error);
 req.onsuccess=()=>{req.result.close();resolve(true);};
 })`,
    { world: 'main' },
  );
  await tab.waitForLoad('PaintingStable');
  const userProfile = await tab.session.exportUserProfile();
  expect(userProfile.storage![new URL(url).origin].indexedDB[0].name).toBe('orders');
  const { tab: restored } = await createSession({ userProfile });
  await restored.goto(url);
  await restored.waitForLoad('DomContentLoaded');
  const result = await restored.getJsValue(
    `new Promise((resolve,reject)=>{
 const req=indexedDB.open('orders');
 req.onsuccess=()=>{
 const db=req.result;
 const tx=db.transaction(['kept','empty'],'readwrite');
 const values=[];
 for(const name of ['kept','empty']){
 const store=tx.objectStore(name);
 store.count().onsuccess=e=>values.push(e.target.result);
 store.add({}).onsuccess=e=>values.push(e.target.result);
 }
 tx.oncomplete=()=>{db.close();resolve(values)};
 tx.onabort=()=>reject(tx.error);
 };
 })`,
    { world: 'main' },
  );
  expect(result).toEqual([1, 11, 0, 11]);
});

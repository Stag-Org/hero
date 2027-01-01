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
test('use the original sibling sequence of a batched insertion', async () => {
  const tab = await openLocal();
  await tab.getJsValue(
    `(()=>{
 const a=document.createElement('b'),b=document.createElement('i'),x=document.createElement('u');
 document.body.append(a,b);b.before(x);return true;
 })()`,
    { world: 'main' },
  );
  await tab.flushDomChanges();
  const changes = tab.session.db.domChanges.all();
  const find = (tag: string) => changes.find(x => x.tagName === tag)!;
  expect(find('I').previousSiblingId).toBe(find('B').nodeId);
  expect(find('U').previousSiblingId).toBe(find('B').nodeId);
});
test('synchronous focus on a new descendant records the actual input', async () => {
  const tab = await openLocal();
  await tab.getJsValue(
    `(()=>{
 const wrapper=document.createElement('div');
 wrapper.innerHTML='<input>';
 document.body.append(wrapper);
 wrapper.firstChild.focus();return true;
 })()`,
    { world: 'main' },
  );
  await tab.flushDomChanges();
  const input = tab.session.db.domChanges.all().find(x => x.tagName === 'INPUT')!;
  expect(tab.session.db.focusEvents.all().at(-1)?.targetNodeId).toBe(input.nodeId);
});
test('a recorder-excluded host does not leak its shadow descendants', async () => {
  const tab = await openLocal();
  await tab.getJsValue(
    `(()=>{
 const host=document.createElement('hero-replay');
 window.doNotTrackElement(host);
 document.body.append(host);
 const root=host.attachShadow({mode:'open'});
 root.innerHTML='<hero-pointer></hero-pointer>';
 window.checkForShadowRoot(host);
 return true;
 })()`,
    { world: 'isolated' },
  );
  await tab.flushDomChanges();
  expect(tab.session.db.domChanges.all().some(x => x.tagName === 'HERO-POINTER')).toBe(false);
});
import { readFileSync } from 'node:fs';
test('capture nodes parsed after initial serialization but before the first paint', async () => {
  const tab = await openLocal();
  const source = readFileSync(require.resolve('../injected-scripts/pageEventsRecorder'), 'utf8');
  const tags = await tab.getJsValue(
    `(()=>{
 const exports={}, callbackName='test', records=[];
 const callback=(_,data)=>records.push(...JSON.parse(data)[0]);
 const ids=new Map();
 const NodeTracker={has:n=>ids.has(n),getNodeId:n=>ids.get(n),track:n=>{if(!ids.has(n))ids.set(n,ids.size+1);return ids.get(n);}};
 window.PaintEvents={};
 ${source}
 document.body.append(document.createElement('article'));
 window.PaintEvents.onEventCallbackFn('FirstContentfulPaint',Date.now());
 records.push(...window.extractDomChanges()[0]);
 return records.filter(x=>x[1].tagName==='ARTICLE').length;
 })()`,
    { world: 'main' },
  );
  expect(tags).toBe(1);
});

test('a frame ID allocated before recording still gets one full node record', async () => {
  const tab = await openLocal();
  const source = readFileSync(require.resolve('../injected-scripts/pageEventsRecorder'), 'utf8');
  const added = await tab.getJsValue(
    `(() => {
      const exports = {}, callbackName = 'test', records = [];
      const callback = (_, data) => records.push(...JSON.parse(data)[0]);
      const ids = new Map();
      const NodeTracker = {
        has: node => ids.has(node),
        getNodeId: node => ids.get(node),
        track(node) {
          if (!ids.has(node)) ids.set(node, ids.size + 1);
          return ids.get(node);
        }
      };
      const frame = document.createElement('iframe');
      frame.name = 'preview';
      document.body.append(frame);
      const id = NodeTracker.track(frame);
      window.PaintEvents = {};
      ${source}
      frame.remove();
      document.body.append(frame);
      records.push(...window.extractDomChanges()[0]);
      return records
        .filter(([action, node]) => action === 2 && node.id === id)
        .map(([, node]) => [node.tagName ?? null, node.attributes?.name ?? null]);
    })()`,
    { world: 'main' },
  );
  expect(added).toEqual([
    ['IFRAME', 'preview'],
    [null, null],
  ]);
});

test.each(['paint', 'flush'])('record a replacement document on %s', async trigger => {
  const tab = await openLocal();
  const source = readFileSync(require.resolve('../injected-scripts/pageEventsRecorder'), 'utf8');
  const result = await tab.getJsValue(
    `(() => {
      const exports = {}, callbackName = 'test', records = [];
      const callback = (_, data) => records.push(...JSON.parse(data)[0]);
      const ids = new Map();
      const NodeTracker = {
        has: node => ids.has(node),
        getNodeId: node => ids.get(node),
        track(node) {
          if (!ids.has(node)) ids.set(node, ids.size + 1);
          return ids.get(node);
        }
      };
      const fresh = () => window.document.implementation.createHTMLDocument();
      let document = fresh();
      window.PaintEvents = {};
      ${source}
      const paint = () => window.PaintEvents.onEventCallbackFn('FirstContentfulPaint', Date.now());
      if ('${trigger}' === 'flush') paint();
      document = fresh();
      document.body.innerHTML = '<h1>Parent</h1><iframe name="subframe"></iframe>';
      if ('${trigger}' === 'paint') paint();
      window.flushPageRecorder('first');
      document.body.append(document.createElement('article'));
      window.flushPageRecorder('again');
      return {
        documents: records.filter(([action]) => action === 0).length,
        nodes: records.map(([, node]) => node.tagName).filter(tag => ['H1', 'IFRAME', 'ARTICLE'].includes(tag))
      };
    })()`,
    { world: 'main' },
  );
  expect(result).toEqual({ documents: 2, nodes: ['H1', 'IFRAME', 'ARTICLE'] });
});

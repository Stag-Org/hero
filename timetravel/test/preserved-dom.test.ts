import { createSession } from '@stag-org/hero-testing/helpers';
import { Helpers } from '@stag-org/hero-testing';
import { readFileSync } from 'node:fs';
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
const source = readFileSync(require.resolve('../injected-scripts/DomActions'), 'utf8');
async function evaluate(code: string) {
  const tab = await openLocal();
  return await tab.getJsValue(
    `(() => {
 const exports={};
 const nodes=new Map();
 const NodeTracker={restore(id,node){nodes.set(id,node)},getWatchedNodeWithId(id){return nodes.get(id)}};
 const debugLog=()=>{};
 ${source}
 const replay=DomActions.replayDomEvent.bind(DomActions);
 ${code}
 })()`,
    { world: 'main' },
  );
}
test('reverse restores the actual children of a replaced body', async () => {
  expect(
    await evaluate(`
 const child=document.body.firstChild;
 const remove={action:3,nodeId:1,tagName:'BODY'};
 const add={action:2,nodeId:2,tagName:'BODY'};
 replay(remove);replay(add);
 document.body.innerHTML='<div>after</div>';
 replay(add,true);replay(remove,true);
 return [child===document.body.firstChild,document.body.textContent];`),
  ).toEqual([true, 'before']);
});
test('a preserved node loses every old attribute and gets them back on reverse', async () => {
  expect(
    await evaluate(`
 document.body.setAttribute('class','before');document.body.id='old';document.body.setAttribute('data-test','1');
 const remove={action:3,nodeId:1,tagName:'BODY'};
 replay(remove);
 const count=document.body.attributes.length;
 replay(remove,true);
 return [count,document.body.id,document.body.className,document.body.dataset.test];`),
  ).toEqual([0, 'old', 'before', '1']);
});
test('reading default form values does not materialize value attributes', async () => {
  expect(
    await evaluate(`
 document.body.innerHTML='<button>Buy</button><input type="checkbox"><option>A</option><input>';
 return Array.from(document.body.children,(el,i)=>{
 nodes.set(i+1,el);
 replay({action:6,nodeId:i+1,properties:{value:i===3?'typed':el.value}});
 return [el.hasAttribute('value'),el.value];
 });`),
  ).toEqual([
    [false, ''],
    [false, 'on'],
    [false, 'A'],
    [false, 'typed'],
  ]);
});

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
import Session from '../lib/HeroMcpSession';
async function form(setup = '') {
  const tab = await openLocal();
  await tab.getJsValue(
    `(()=>{
 document.body.innerHTML='<select id="s"><option>A</option><option>B</option><option>C</option><option>D</option></select>';
 window.seen=[];
 s.onchange=()=>{seen.push(s.value)};
 ${setup}
 return true;
 })()`,
    { world: 'main' },
  );
  const ref = await tab.getJsValue<number>(
    "NodeTracker.watchNode(document.querySelector('select'))",
    { world: 'isolated' },
  );
  const session = new Session();
  const hero = {
    interact: async ({ keyPress }: any) => {
      if (keyPress === 'Escape') return;
      await tab.getJsValue(
        `(()=>{
 const next=[...s.options].find(x=>x.index>s.selectedIndex && !x.disabled);
 if(next){s.selectedIndex=next.index;s.dispatchEvent(new Event('change'));}
 return true;
 })()`,
        { world: 'main' },
      );
    },
  };
  vi.spyOn(session as any, 'act').mockImplementation(async (action: any) =>
    action(hero, { focus: async () => {} }, tab, ref),
  );
  return {
    select: (value: string) => session.select(ref, value),
    read: () => tab.getJsValue('[s.value,...seen]', { world: 'main' }),
  };
}
test('a multi-step choice cannot emit intermediate changes', async () => {
  const { select, read } = await form();
  await select('C');
  expect(await read()).toEqual(['C', 'C']);
});
test('disabled options are skipped by the keyboard and cannot be forced', async () => {
  const { select, read } = await form('s.options[1].disabled=true;');
  await select('C');
  expect(await read()).toEqual(['C', 'C']);
  await expect(select('B')).rejects.toThrow(/disabled/i);
  expect(await read()).toEqual(['C', 'C']);
});
test('a reordered option at the old target index is not success', async () => {
  const { select, read } = await form(
    "s.onchange=()=>{seen.push(s.value);if(s.value==='B')s.insertBefore(s.options[1],s.options[3]);};",
  );
  await select('C');
  expect(await read()).toEqual(['C', 'C']);
});
test('replacing the selection from a change listener is detected', async () => {
  const { select } = await form("s.onchange=()=>{s.options[s.selectedIndex].text='other';};");
  await expect(select('B')).rejects.toThrow(/option/);
});

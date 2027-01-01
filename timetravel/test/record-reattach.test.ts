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
import MirrorNetwork from '../lib/MirrorNetwork';
import MirrorPage from '../lib/MirrorPage';
import DomChangesTable from '@stag-org/hero-core/models/DomChangesTable';
async function recorded(tab: Awaited<ReturnType<typeof openLocal>>) {
  await tab.flushDomChanges();
  const recording = DomChangesTable.toDomRecording(
    tab.session.db.domChanges.all(),
    new Set([tab.mainFrameId]),
    tab.session.db.frames.frameDomNodePathsById,
  );
  const mirror = new MirrorPage(
    new MirrorNetwork({ loadResourceDetails: () => null as any }),
    recording,
    false,
    false,
  );
  try {
    await mirror.openInContext(tab.page.browserContext, tab.sessionId);
    await mirror.load();
    return await mirror.outerHTML();
  } finally {
    await mirror.close();
  }
}
test('restore detached edits to text, attributes and descendants on reattachment', async () => {
  const tab = await openLocal();
  await tab.getJsValue(
    `document.body.innerHTML='<section class="old"><p>before</p><b>remove</b></section>'`,
    { world: 'main' },
  );
  await tab.flushDomChanges();
  await tab.getJsValue("window.saved=document.querySelector('section');saved.remove();true", {
    world: 'main',
  });
  await tab.flushDomChanges();
  await tab.getJsValue(
    `(()=>{
 const section=window.saved;
 section.className='new';
 section.firstChild.firstChild.data='after';
 section.lastChild.remove();
 section.firstChild.append(document.createElement('span'));
 document.body.append(section);
 return true;
 })()`,
    { world: 'main' },
  );
  expect(await recorded(tab)).toContain('<section class="new"><p>after<span></span></p></section>');
});
test('do not report edits for a tree that stays detached', async () => {
  const tab = await openLocal();
  await tab.getJsValue("window.saved=document.querySelector('p');saved.remove();true", {
    world: 'main',
  });
  await tab.flushDomChanges();
  await tab.getJsValue("saved.setAttribute('id','offscreen');true", { world: 'main' });
  await tab.flushDomChanges();
  expect(tab.session.db.domChanges.all().some(x => x.attributes?.id === 'offscreen')).toBe(false);
});

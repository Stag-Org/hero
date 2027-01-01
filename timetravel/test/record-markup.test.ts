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
test('record a template subtree and later changes to its content fragment', async () => {
  const tab = await openLocal();
  await tab.getJsValue(`document.body.innerHTML='<template><p>before</p></template>'`, {
    world: 'main',
  });
  await tab.flushDomChanges();
  await tab.getJsValue("document.querySelector('template').content.firstChild.textContent='Row'", {
    world: 'main',
  });
  expect(await recorded(tab)).toContain('<template><p>Row</p></template>');
});
test('replay simultaneous SVG href and xlink:href changes', async () => {
  const tab = await openLocal();
  await tab.getJsValue(`document.body.innerHTML='<svg><use/></svg>'`, { world: 'main' });
  await tab.flushDomChanges();
  await tab.getJsValue(
    `(()=>{
 const node=document.querySelector('use');
 node.setAttribute('href','#first');
 node.setAttributeNS('http://www.w3.org/1999/xlink','xlink:href','#second');
 return true;
 })()`,
    { world: 'main' },
  );
  const html = await recorded(tab);
  expect(html).toContain(' href="#first"');
  expect(html).toContain(' xlink:href="#second"');
});
test('removing the namespaced attribute keeps the unqualified attribute', async () => {
  const tab = await openLocal();
  await tab.getJsValue(
    `document.body.innerHTML='<svg><use href="#first" xlink:href="#second"/></svg>'`,
    { world: 'main' },
  );
  await tab.flushDomChanges();
  await tab.getJsValue(
    `document.querySelector('use').removeAttributeNS('http://www.w3.org/1999/xlink','href');true`,
    { world: 'main' },
  );
  const html = await recorded(tab);
  expect(html).toContain(' href="#first"');
  expect(html).not.toContain(' xlink:href=');
});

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
import { snapshotScript, ISnapshotResult } from '../lib/snapshotScript';
import { pageHtmlScript, IPageHtml, htmlToMarkdown } from '../lib/markdown';
async function read(html: string, setup = '') {
  const tab = await openLocal();
  await tab.getJsValue('document.body.innerHTML=' + JSON.stringify(html) + ';' + setup + ';true', {
    world: 'main',
  });
  const { outline } = await tab.getJsValue<ISnapshotResult>(snapshotScript + '({maxChars:5000})', {
    world: 'isolated',
  });
  const page = await tab.getJsValue<IPageHtml>(pageHtmlScript + '(false)', { world: 'isolated' });
  return [outline, htmlToMarkdown(page.html)];
}
test('offscreen auto sections retain controls', async () => {
  const [outline] = await read(
    '<div style="height:20000px"></div><section style="content-visibility:auto"><button>Further</button></section>',
    'document.body.offsetHeight',
  );
  expect(outline).toContain('button "Further"');
});
test('hidden hosts can contain visible descendants', async () => {
  for (const value of await read(
    '<div style="visibility:hidden">invisible<button style="visibility:visible">Shown</button></div><div style="display:none"><button>Excluded</button></div>',
  )) {
    expect(value).toContain('Shown');
    expect(value).not.toContain('invisible');
    expect(value).not.toContain('Excluded');
  }
});
test('slots provide the shadow button name and ordered content exactly once', async () => {
  const [outline, markdown] = await read(
    '<my-card><span slot="body">Body</span><span slot="action">Save</span>Unassigned</my-card>',
    `document.querySelector('my-card').attachShadow({mode:'open'}).innerHTML='<button><slot name="action">Fallback</slot></button><slot name="body"></slot>'`,
  );
  expect(outline).toContain('button "Save"');
  for (const value of [outline, markdown]) {
    expect(value.match(/Save/g)).toHaveLength(1);
    expect(value.indexOf('Save')).toBeLessThan(value.indexOf('Body'));
    expect(value).not.toMatch(/Unassigned|Fallback/);
  }
});

test('rendered table cell and row boundaries survive serialization', async () => {
  const [, md] = await read(
    '<table><tr><th>Item</th><th>Price</th></tr><tr><td>Pro</td><td>$20</td></tr></table>',
  );
  expect(md).toContain('| Pro | $20 |');
});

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
import { htmlToMarkdown, pageHtmlScript, IPageHtml } from '../lib/markdown';
async function read(html: string) {
  const tab = await openLocal();
  await tab.getJsValue('document.body.innerHTML=' + JSON.stringify(html), { world: 'main' });
  const page = await tab.getJsValue<IPageHtml>(pageHtmlScript + '(true)', { world: 'isolated' });
  return htmlToMarkdown(page.html);
}
test('retain peer articles and exclude site navigation', async () => {
  const md = await read(
    '<nav>Home</nav><article>First full story</article><article>Second story</article><article>Third story</article>',
  );
  expect(md).toContain('First full story');
  expect(md).toContain('Second story');
  expect(md).toContain('Third story');
  expect(md).not.toContain('Home');
});
test('an accordion question and its answer stay together', async () => {
  const md = await read(
    '<main><h3><button>How do refunds work?</button></h3><p>Within 14 days.</p><button hidden>Secret</button></main>',
  );
  expect(md).toContain('### How do refunds work?');
  expect(md).toContain('Within 14 days.');
  expect(md).not.toContain('Secret');
});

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
async function snapshot(html: string, setup = '', maxChars = 10000) {
  const tab = await openLocal();
  await tab.getJsValue('document.body.innerHTML=' + JSON.stringify(html) + ';' + setup + ';true', {
    world: 'main',
  });
  return await tab.getJsValue<ISnapshotResult>(
    snapshotScript + '(' + JSON.stringify({ maxChars }) + ')',
    { world: 'isolated' },
  );
}
test('a heading can contain a real link', async () => {
  const { outline } = await snapshot('<h2><a href="#faq">Questions</a></h2>');
  expect(outline).toContain('link "Questions" [ref=');
  expect(outline).toContain('heading');
});
test('a native listbox exposes options and multiple selections', async () => {
  const { outline } = await snapshot(
    '<select multiple><option selected>A</option><option>B</option><option selected>C</option></select>',
  );
  expect(outline).toContain('value="A | C"');
  expect(outline).toContain('options="A | B | C"');
});
test('the sixteenth option is discoverable', async () => {
  const { outline } = await snapshot(
    '<select>' + '<option>n</option>'.repeat(15) + '<option>France</option></select>',
  );
  expect(outline).toContain('France');
});
test('focusable panels do not consume their long-form contents as a label', async () => {
  const { outline } = await snapshot(
    '<div role="tabpanel" tabindex="0"><p>' +
      'word '.repeat(32) +
      '</p><p>final paragraph</p></div>',
  );
  expect(outline).toContain('final paragraph');
});
test('custom comboboxes expose a value or visible button label without exposing passwords', async () => {
  const { outline } = await snapshot(
    '<input role="combobox" aria-label="City" value="Paris"><button role="combobox">Medium</button><input role="combobox" type="password" value="hidden">',
  );
  expect(outline).toContain('value="Paris"');
  expect(outline).toContain('combobox "Medium"');
  expect(outline).not.toContain('hidden');
});
test('inherited disabled, mixed checkbox and image input names are visible', async () => {
  const { outline } = await snapshot(
    '<fieldset disabled><input type="image" alt="Search"><input type="checkbox"></fieldset><div role="checkbox" aria-checked="mixed">All</div>',
    "document.querySelector('[type=checkbox]').indeterminate=true",
  );
  expect(outline).toMatch(/button "Search".*disabled/);
  expect(outline.match(/mixed/g)).toHaveLength(2);
});

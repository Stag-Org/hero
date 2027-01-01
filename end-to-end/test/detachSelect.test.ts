import { Helpers, Hero } from '@stag-org/hero-testing';

let hero: Hero;
beforeAll(async () => {
  const server = await Helpers.runKoaServer();
  server.get('/controls', ctx => {
    ctx.body = `<html><body>
      <select id="full"><option>one</option><option>two</option></select>
      <select id="empty"></select>
    </body></html>`;
  });
  hero = new Hero();
  await hero.goto(server.baseUrl + '/controls');
  await hero.waitForLoad('AllContentLoaded');
});
afterAll(async () => {
  await hero?.close();
  await Helpers.afterAll();
});
test('detaches the entire select, preserving both options', async () => {
  const select = await hero.querySelector('#full').$detach();
  expect(select.tagName).toBe('SELECT');
  expect(select.id).toBe('full');
  expect(Array.from(select.querySelectorAll('option'), x => x.textContent)).toEqual(['one', 'two']);
});
test('an empty select is still a single element', async () => {
  const select = await hero.querySelector('#empty').$detach();
  expect(select.outerHTML).toBe('<select id="empty"></select>');
});
test('an explicit list of options still detaches both entries', async () => {
  const options = await hero.querySelectorAll('option').$detach();
  expect(options.map(x => x.textContent)).toEqual(['one', 'two']);
});

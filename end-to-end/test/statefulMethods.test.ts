import { Helpers, Hero } from '@stag-org/hero-testing';
import { XPathResult } from '@stag-org/hero-interfaces/AwaitedDom';

let hero: Hero;
beforeAll(async () => {
  const server = await Helpers.runKoaServer();
  server.get('/stateful', ctx => {
    ctx.body =
      '<html><body><p>first</p><p>second</p><table><tbody><tr></tr></tbody></table></body></html>';
  });
  hero = new Hero();
  await hero.goto(server.baseUrl + '/stateful');
  await hero.waitForLoad('AllContentLoaded');
});
afterAll(async () => {
  await hero?.close();
  await Helpers.afterAll();
});

async function iterator() {
  return await hero.document.evaluate(
    '//p',
    hero.document,
    null,
    XPathResult.ORDERED_NODE_ITERATOR_TYPE,
    null,
  );
}
test('concurrent and repeated reads preserve a saved iterateNext result', async () => {
  const result = await iterator();
  const next = result.iterateNext();
  expect(await Promise.all([next.textContent, next.textContent])).toEqual(['first', 'first']);
  expect(await next.textContent).toBe('first');
  expect(await result.iterateNext().textContent).toBe('second');
  await expect(result.iterateNext()).resolves.toBeNull();
});
test('a method argument and a later read refer to the same match', async () => {
  const result = await iterator();
  const next = result.iterateNext();
  expect(await hero.querySelector('p').isSameNode(next)).toBe(true);
  expect(await next.textContent).toBe('first');
});
test('only a separate insertCell call adds another cell', async () => {
  const row = hero.querySelector('tr');
  const cell = row.insertCell(-1);
  expect(await cell.tagName).toBe('TD');
  expect(await cell.textContent).toBe('');
  expect(await row.cells.length).toBe(1);
  expect(await row.insertCell(-1).tagName).toBe('TD');
  expect(await row.cells.length).toBe(2);
});

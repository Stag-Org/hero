import { Hero, Helpers } from '@stag-org/hero-testing';

afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

test('a path-scoped cookie can be read and removed on the matching page', async () => {
  const server = await Helpers.runKoaServer();
  server.get('/shop/cart', ctx => {
    ctx.cookies.set('view', 'grid', { path: '/shop' });
    ctx.body = 'cart';
  });
  const hero = new Hero();
  Helpers.needsClosing.push(hero);
  await hero.goto(`${server.baseUrl}/shop/cart`);
  const storage = hero.activeTab.cookieStorage;
  expect((await storage.getItem('view'))?.value).toBe('grid');
  await storage.removeItem('view');
  expect(await storage.length).toBe(0);
});

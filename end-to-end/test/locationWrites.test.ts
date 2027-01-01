import { Helpers, Hero } from '@stag-org/hero-testing';

test('assigning a hash updates the real URL across Location wrappers', async () => {
  const server = await Helpers.runKoaServer();
  server.get('/location', ctx => {
    ctx.body = '<html><body>location</body></html>';
  });
  const hero = new Hero();
  try {
    await hero.goto(server.baseUrl + '/location#before');
    expect(await hero.document.location.hash).toBe('#before');
    hero.document.location.hash = '#after';
    expect(await hero.document.location.hash).toBe('#after');
    expect(await hero.getJsValue('window.location.href')).toBe(server.baseUrl + '/location#after');
    hero.document.location.href = '#another';
    expect(await hero.document.location.hash).toBe('#another');
  } finally {
    await hero.close();
    await Helpers.afterAll();
  }
});

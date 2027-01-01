import { Helpers, Hero } from '@stag-org/hero-testing';

test('a nested style argument can be the first lookup inside a closed shadow root', async () => {
  const server = await Helpers.runKoaServer();
  server.get('/component', ctx => {
    ctx.body = `<html><body><div></div><script>
      const root = document.querySelector('div').attachShadow({ mode: 'closed' });
      root.innerHTML = '<span style="color:rgb(1, 2, 3)">test</span>';
    </script></body></html>`;
  });
  const hero = new Hero();
  try {
    await hero.goto(server.baseUrl + '/component');
    await hero.waitForLoad('AllContentLoaded');
    const span = hero.querySelector('div').shadowRoot.querySelector('span');
    expect(await hero.getComputedStyle(span).getPropertyValue('color')).toBe('rgb(1, 2, 3)');
    expect(await span.textContent).toBe('test');
  } finally {
    await hero.close();
    await Helpers.afterAll();
  }
});

import { Helpers, Hero } from '@stag-org/hero-testing';

let hero: Hero;
beforeAll(async () => {
  const server = await Helpers.runKoaServer();
  server.get('/frame', ctx => {
    ctx.body = `<html><body>
      <div style="position:absolute;top:-50px;left:-50px;width:20px;height:20px"></div>
      <button>Visible</button></body></html>`;
  });
  server.get('/targets', ctx => {
    ctx.body = `<html><body><!-- note -->
      <select><optgroup label="Group"><option>Test</option></optgroup></select>
      <a style="display:block;width:100px;height:40px"><x-card style="display:block;height:100%"></x-card></a>
      <div id="other" style="position:relative;width:100px;height:40px"></div>
      <div style="position:relative;width:100px;height:40px;top:-40px;background:red"></div>
      <div id="host"></div>
      <iframe style="position:absolute;top:250px;left:200px;border:none" src="/frame"></iframe>
      <script>
        document.querySelector('x-card').attachShadow({mode:'open'}).innerHTML = '<div style="height:100%"></div>';
        document.querySelector('#host').attachShadow({mode:'open'}).innerHTML = '<input><input id="second">';
      </script></body></html>`;
  });
  hero = new Hero();
  await hero.goto(server.baseUrl + '/targets');
  await hero.waitForLoad('AllContentLoaded');
});
afterAll(async () => {
  await hero?.close();
  await Helpers.afterAll();
});
test('frame viewport starts at its own top left', async () => {
  const frame = await hero.getFrameEnvironment(hero.querySelector('iframe'));
  const status = await frame!.getComputedVisibility(frame!.querySelector('div'));
  expect(status.boundingClientRect).toMatchObject({ x: 150, y: 200 });
  expect(status).toMatchObject({
    isOnscreenHorizontal: false,
    isOnscreenVertical: false,
    isClickable: false,
  });
  expect(await frame!.querySelector('button').$isClickable).toBe(true);
});
test('an option uses the visible select for hit testing through an optgroup', async () => {
  expect(await hero.querySelector('option').$isClickable).toBe(true);
});
test('a component child can receive the click for its ancestor', async () => {
  expect(await hero.querySelector('#other').$isClickable).toBe(false);
  expect(await hero.querySelector('a').$isClickable).toBe(true);
});
test('focus is relative to the containing shadow root', async () => {
  const host = hero.querySelector('#host');
  const target = host.shadowRoot.querySelector('input');
  await target.focus();
  expect(await host.$hasFocus).toBe(true);
  expect(await host.shadowRoot.querySelector('#second').$hasFocus).toBe(false);
  expect(await target.$hasFocus).toBe(true);
});
test('a comment node exists without visual geometry', async () => {
  const status = await hero.getComputedVisibility(hero.document.body.firstChild);
  expect(status).toMatchObject({ nodeExists: true, isVisible: false, isClickable: false });
});

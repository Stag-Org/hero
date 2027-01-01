import { Helpers, Hero } from '@stag-org/hero-testing';
import { InternalPropertiesSymbol } from '@stag-org/hero/lib/internal';
import CoreSession from '@stag-org/hero/lib/CoreSession';
import { HeroReplay } from '@stag-org/hero';

let koaServer: Helpers.ITestKoaServer;
beforeAll(async () => {
  koaServer = await Helpers.runKoaServer();
});
afterAll(() => Promise.all([Helpers.afterAll(), Helpers.afterAll()]));
afterEach(() => Promise.all([Helpers.afterEach(), Helpers.afterEach()]));

describe('basic Element tests', () => {
  it('can extract elements', async () => {
    koaServer.get('/element-basic', ctx => {
      ctx.body = `
        <body>
          <div class="test1">test 1</div>
          <div class="test2">
            <ul><li>Test 2</li></ul>
          </div>
        </body>
      `;
    });
    const [hero] = await openBrowser(`/element-basic`);
    const test1Element = await hero.document.querySelector('.test1');
    await test1Element.$addToDetachedElements('a');
    await test1Element.nextElementSibling.$addToDetachedElements('b');

    const heroReplay = new HeroReplay({ hero });
    const elementsA = await heroReplay.detachedElements.getAll('a');
    expect(elementsA).toHaveLength(1);
    expect(elementsA[0].outerHTML).toBe('<div class="test1">test 1</div>');

    const heroReplayWithSessionId = new HeroReplay({
      replaySessionId: await hero.sessionId,
      replaySessionToken: await hero.sessionToken,
      connectionToCore: Hero.getDirectConnectionToCore(),
    });
    Helpers.needsClosing.push(heroReplayWithSessionId);
    const elementsB = await heroReplayWithSessionId.detachedElements.getAll('b');
    expect(elementsB[0].outerHTML).toBe(`<div class="test2">
            <ul><li>Test 2</li></ul>
          </div>`);

    await expect(hero.detachedElements.names).resolves.toMatchObject(['a', 'b']);
  });

  it('can extract selectorAll lists', async () => {
    koaServer.get('/element-list', ctx => {
      ctx.body = `
        <body>

            <ul>
              <li class="valid">Test 1</li>
              <li class="invalid">Test 2</li>
              <li class="invalid">Test 3</li>
              <li class="valid">Test 4</li>
              <li class="valid">Test 5</li>
            </ul>
        </body>
      `;
    });
    const [hero] = await openBrowser(`/element-list`);
    const sessionId = await hero.sessionId;
    const sessionToken = await hero.sessionToken;
    await hero.document.querySelectorAll('.valid').$addToDetachedElements('valid');
    await expect(hero.detachedElements.names).resolves.toMatchObject(['valid']);
    await hero.close();

    const heroReplay = new HeroReplay({
      replaySessionId: sessionId,
      replaySessionToken: sessionToken,
      connectionToCore: Hero.getDirectConnectionToCore(),
    });
    Helpers.needsClosing.push(heroReplay);
    const valid = await heroReplay.detachedElements.getAll('valid');
    expect(valid).toHaveLength(3);
    expect(valid[0].outerHTML).toBe('<li class="valid">Test 1</li>');
    expect(valid[1].outerHTML).toBe('<li class="valid">Test 4</li>');
    expect(valid[2].outerHTML).toBe('<li class="valid">Test 5</li>');

    await expect(heroReplay.detachedElements.names).resolves.toMatchObject(['valid']);
  });

  it('does not run page scripts when collecting element html', async () => {
    // each script changes its target only when it runs outside the live page
    const change = (id: number): string =>
      `if (!window.isLivePage) document.getElementById('target${id}').textContent = 'changed';`;
    koaServer.get('/element-scripts', ctx => {
      ctx.body = `<!DOCTYPE html>
<html>
<head><script>window.isLivePage = true;</script></head>
<body>
  <div id="content">
    <div id="target1">original 1</div>
    <div id="target2">original 2</div>
    <div id="target3">original 3</div>
    <div id="target4">original 4</div>
    <script>${change(2)}</script>
    <img src="/element-scripts-missing.png" onerror="${change(3)}">
  </div>
  <div id="nonce-scripts">
    <script nonce="hero-timetravel">${change(1)}</script>
    <svg><script nonce="hero-timetravel">${change(4)}</script></svg>
  </div>
</body>
</html>`;
    });
    const [hero] = await openBrowser(`/element-scripts`);

    for (let id = 1; id <= 4; id += 1) {
      const target = await hero.document.querySelector(`#target${id}`).$detach();
      expect(target.outerHTML).toBe(`<div id="target${id}">original ${id}</div>`);
    }

    // scripts and handlers come back as recorded
    const liveContent = await hero.document.querySelector('#content').outerHTML;
    await hero.document.querySelector('#content').$addToDetachedElements('content');
    const [content] = await hero.detachedElements.getAll('content');
    expect(content.outerHTML).toBe(liveContent);

    const liveNonceScripts = await hero.document.querySelector('#nonce-scripts').outerHTML;
    await hero.document.querySelector('#nonce-scripts').$addToDetachedElements('nonce-scripts');
    const [nonceScripts] = await hero.detachedElements.getAll('nonce-scripts');
    // Chrome empties nonce attributes in a document served with a security policy header
    expect(nonceScripts.outerHTML).toBe(liveNonceScripts.replace(/nonce="[^"]*"/g, 'nonce=""'));
  });
});

async function openBrowser(path: string): Promise<[Hero, CoreSession]> {
  const hero = new Hero();
  Helpers.needsClosing.push(hero);
  const coreSession = await hero[InternalPropertiesSymbol].coreSessionPromise;
  await hero.goto(`${koaServer.baseUrl}${path}`);
  await hero.waitForPaintingStable();
  return [hero, coreSession];
}

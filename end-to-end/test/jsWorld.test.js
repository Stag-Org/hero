"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const hero_testing_1 = require("@stag-org/hero-testing");
let koaServer;
beforeAll(async () => {
    koaServer = await hero_testing_1.Helpers.runKoaServer();
    koaServer.get('/js-world', ctx => {
        ctx.body = `<body>
<h1 id="heading">Worlds</h1>
<iframe src="/js-world-frame"></iframe>
<script>
  window.pageGlobal = 'page';
  var pageVar = 'var';
  window.stringifyCalls = 0;
  const stringify = JSON.stringify;
  JSON.stringify = function (...args) {
    window.stringifyCalls += 1;
    return stringify.apply(this, args);
  };
</script>
</body>`;
    });
    koaServer.get('/js-world-frame', ctx => {
        ctx.body = `<body><script>window.frameGlobal = 'frame';</script></body>`;
    });
});
afterAll(hero_testing_1.Helpers.afterAll);
afterEach(hero_testing_1.Helpers.afterEach);
async function openPage(options = {}) {
    const hero = new hero_testing_1.Hero(options);
    hero_testing_1.Helpers.needsClosing.push(hero);
    await hero.goto(`${koaServer.baseUrl}/js-world`);
    await hero.waitForPaintingStable();
    return hero;
}
describe('getJsValue worlds (#42)', () => {
    it('runs in the isolated world by default: same DOM, its own globals', async () => {
        const hero = await openPage();
        await expect(hero.getJsValue(`document.querySelector('#heading').textContent`)).resolves.toBe('Worlds');
        await expect(hero.getJsValue('typeof window.pageGlobal')).resolves.toBe('undefined');
        // the page replaced JSON.stringify; the isolated world has the original
        await expect(hero.getJsValue('JSON.stringify([1, 2])')).resolves.toBe('[1,2]');
        await expect(hero.getJsValue('window.stringifyCalls', { world: 'main' })).resolves.toBe(0);
    });
    it('runs in the main world when asked, as before', async () => {
        const hero = await openPage();
        await expect(hero.getJsValue('window.pageGlobal', { world: 'main' })).resolves.toBe('page');
        await expect(hero.activeTab.getJsValue('pageVar', { world: 'main' })).resolves.toBe('var');
        const frame = await hero.getFrameEnvironment(hero.document.querySelector('iframe'));
        await frame.waitForLoad('DomContentLoaded');
        await expect(frame.getJsValue('window.frameGlobal', { world: 'main' })).resolves.toBe('frame');
        await expect(frame.getJsValue('typeof window.frameGlobal')).resolves.toBe('undefined');
    });
    it('says how to reach a page global from the isolated world', async () => {
        const hero = await openPage();
        await expect(hero.getJsValue('pageVar')).rejects.toThrow('{ world: "main" }');
        // other errors are left alone
        await expect(hero.getJsValue('null.x')).rejects.not.toThrow('{ world: "main" }');
    });
    it('uses the session default when a call does not say', async () => {
        const hero = await openPage({ defaultJsWorld: 'main' });
        await expect(hero.getJsValue('window.pageGlobal')).resolves.toBe('page');
        await expect(hero.getJsValue('typeof window.pageGlobal', { world: 'isolated' })).resolves.toBe('undefined');
    });
});
//# sourceMappingURL=jsWorld.test.js.map
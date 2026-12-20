"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const hero_1 = require("@stag-org/hero");
const hero_testing_1 = require("@stag-org/hero-testing");
const hero_core_1 = require("@stag-org/hero-core");
const execute_js_plugin_1 = require("@stag-org/execute-js-plugin");
let koaServer;
beforeAll(async () => {
    koaServer = await hero_testing_1.Helpers.runKoaServer();
    hero_testing_1.Helpers.onClose(() => {
        koaServer.close();
    }, true);
});
afterAll(hero_testing_1.Helpers.afterAll);
afterEach(hero_testing_1.Helpers.afterEach);
test('it should load a dependency not registered through Core.use when allowDynamicPluginLoading = true', async () => {
    koaServer.get('/test2', ctx => {
        ctx.body = `<body>
<script>
    window.testRun = function() {
      return 'ItWorks';
    }
</script>
</body>`;
    });
    hero_core_1.default.allowDynamicPluginLoading = true;
    const hero = new hero_testing_1.Hero();
    hero_testing_1.Helpers.onClose(() => hero.close(), true);
    hero.use(execute_js_plugin_1.default);
    await hero.goto(`${koaServer.baseUrl}/test2`);
    await hero.activeTab.waitForLoad(hero_1.LocationStatus.DomContentLoaded);
    // @ts-ignore
    const response = await hero.executeJs({ world: 'main' }, () => {
        // @ts-ignore
        return window.testRun();
    });
    expect(response).toEqual('ItWorks');
    await hero.close();
    hero_core_1.default.allowDynamicPluginLoading = false;
});
test('it should fail if dependency not registered and allowDynamicPluginLoading = false', async () => {
    hero_core_1.default.allowDynamicPluginLoading = false;
    const hero = new hero_testing_1.Hero();
    hero_testing_1.Helpers.onClose(() => hero.close(), true);
    hero.use(execute_js_plugin_1.default);
    await expect(hero.goto(`${koaServer.baseUrl}/test2`)).rejects.toThrow('This Hero Core only loads the plugins registered on it');
    await hero.close();
});
//# sourceMappingURL=dependencies.test.js.map
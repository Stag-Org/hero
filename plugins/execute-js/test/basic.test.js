"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const hero_1 = require("@stag-org/hero");
const hero_testing_1 = require("@stag-org/hero-testing");
const hero_core_1 = require("@stag-org/hero-core");
const execute_js_plugin_1 = require("@stag-org/execute-js-plugin");
const CorePlugin_1 = require("../lib/CorePlugin");
let koaServer;
beforeAll(async () => {
    hero_core_1.default.use(CorePlugin_1.default);
    hero_core_1.default.allowDynamicPluginLoading = false;
    koaServer = await hero_testing_1.Helpers.runKoaServer();
    hero_testing_1.Helpers.onClose(() => {
        koaServer.close();
    }, true);
});
afterAll(hero_testing_1.Helpers.afterAll);
afterEach(hero_testing_1.Helpers.afterEach);
test('it should run function in browser and return response', async () => {
    koaServer.get('/test1', ctx => {
        ctx.body = `<body>
<script>
    window.testRun = function() {
      return 'ItWorks';
    }
</script>
</body>`;
    });
    const hero = new hero_testing_1.Hero();
    hero_testing_1.Helpers.onClose(() => hero.close());
    hero.use(execute_js_plugin_1.default);
    await hero.goto(`${koaServer.baseUrl}/test1`);
    await hero.activeTab.waitForLoad(hero_1.LocationStatus.DomContentLoaded);
    const response = await hero.executeJs({ world: 'main' }, () => {
        // @ts-ignore
        return window.testRun();
    });
    expect(response).toEqual('ItWorks');
    await hero.close();
});
test('it can pass parameters and get results', async () => {
    koaServer.get('/test2', ctx => {
        ctx.body = `<body>
<script>
    window.testRun = function(num) {
      return num + 1;
    }
</script>
</body>`;
    });
    // the session default applies when a call doesn't name a world
    const hero = new hero_testing_1.Hero({ defaultJsWorld: 'main' });
    hero_testing_1.Helpers.onClose(() => hero.close());
    hero.use(execute_js_plugin_1.default);
    await hero.goto(`${koaServer.baseUrl}/test2`);
    await hero.activeTab.waitForLoad(hero_1.LocationStatus.DomContentLoaded);
    const response = await hero.executeJs(num => {
        // @ts-ignore
        return window.testRun(num);
    }, 1);
    expect(response).toEqual(2);
    await hero.close();
});
test('it should run function in iframe', async () => {
    koaServer.get('/iframe-host', ctx => {
        ctx.body = `<body>
<h1>Iframe page</h1>
<iframe src="/iframe" id="iframe"></iframe>
<script>
    window.testFunc = function() {
      return "page";
    }
</script>
</body>`;
    });
    koaServer.get('/iframe', ctx => {
        ctx.body = `<body>
<script>
    window.testFunc = function() {
      return "iframe";
    }
</script>
</body>`;
    });
    const hero = new hero_testing_1.Hero();
    hero_testing_1.Helpers.onClose(() => hero.close());
    hero.use(execute_js_plugin_1.default);
    await hero.goto(`${koaServer.baseUrl}/iframe-host`);
    await hero.waitForPaintingStable();
    const iframe = (await hero.getFrameEnvironment(hero.document.querySelector('iframe')));
    await iframe.waitForLoad(hero_1.LocationStatus.DomContentLoaded);
    await expect(iframe.executeJs({ world: 'main' }, () => {
        // @ts-ignore
        return window.testFunc();
    })).resolves.toBe('iframe');
    await expect(hero.activeTab.executeJs({ world: 'main' }, () => {
        // @ts-ignore
        return window.testFunc();
    })).resolves.toBe('page');
    await expect(hero.executeJs({ world: 'main' }, () => {
        // @ts-ignore
        return window.testFunc();
    })).resolves.toBe('page');
    await hero.close();
});
test('it runs in the isolated world by default, out of sight of the page', async () => {
    koaServer.get('/isolated', ctx => {
        ctx.body = `<body>
<div id="target">from the DOM</div>
<script>
    window.testRun = function() {
      return 'ItWorks';
    }
    window.stringifyCalls = 0;
    const stringify = JSON.stringify;
    JSON.stringify = function (...args) {
      window.stringifyCalls += 1;
      return stringify.apply(this, args);
    }
</script>
</body>`;
    });
    const hero = new hero_testing_1.Hero();
    hero_testing_1.Helpers.onClose(() => hero.close());
    hero.use(execute_js_plugin_1.default);
    await hero.goto(`${koaServer.baseUrl}/isolated`);
    await hero.activeTab.waitForLoad(hero_1.LocationStatus.DomContentLoaded);
    // same DOM, own globals
    await expect(hero.executeJs(() => {
        return JSON.stringify([document.querySelector('#target').textContent]);
    })).resolves.toBe('["from the DOM"]');
    await expect(hero.getJsValue('window.stringifyCalls', { world: 'main' })).resolves.toBe(0);
    await expect(hero.executeJs(() => {
        // @ts-ignore
        return typeof window.testRun;
    })).resolves.toBe('undefined');
    // the page's replaced JSON.stringify runs only when asked for the main world
    await hero.executeJs({ world: 'main' }, () => JSON.stringify([1]));
    await expect(hero.getJsValue('window.stringifyCalls', { world: 'main' })).resolves.toBe(1);
    // a page global read from the isolated world says how to reach it
    await expect(hero.executeJs(() => {
        // @ts-ignore
        return testRun();
    })).rejects.toThrow('{ world: "main" }');
    await hero.close();
});
//# sourceMappingURL=basic.test.js.map
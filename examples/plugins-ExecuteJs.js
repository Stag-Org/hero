"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const hero_core_1 = require("@stag-org/hero-core");
const hero_1 = require("@stag-org/hero");
const execute_js_plugin_1 = require("@stag-org/execute-js-plugin");
hero_core_1.default.use(execute_js_plugin_1.default);
// NOTE: Ulixee Hero ran this with a Ulixee Cloud in the same process. This fork has no Cloud (see
// docs/futures/cloud.md): ./server starts a CoreServer, so pass its address and token to Hero as
// connectionToCore.
require("./server");
(async function main() {
    const hero = new hero_1.default();
    hero.use(execute_js_plugin_1.default);
    await hero.goto('https://ulixee.org');
    await hero.activeTab.waitForPaintingStable();
    const divs = await hero.executeJs(() => {
        // @ts-ignore
        return window.document.querySelectorAll('div').length;
    });
    console.log('Divs on https://ulixee.org?', divs);
    await hero.close();
})();
//# sourceMappingURL=plugins-ExecuteJs.js.map
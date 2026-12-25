"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const hero_core_1 = __importDefault(require("@stag-org/hero-core"));
const hero_playground_1 = __importDefault(require("@stag-org/hero-playground"));
const execute_js_plugin_1 = __importDefault(require("@stag-org/execute-js-plugin"));
hero_core_1.default.use(execute_js_plugin_1.default);
// NOTE: the plugin has to run in Core too, so this example runs Core in the same process with
// @stag-org/hero-playground.
(async function main() {
    const hero = new hero_playground_1.default();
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
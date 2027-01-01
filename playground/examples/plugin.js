"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const default_browser_emulator_1 = __importDefault(require("@stag-org/default-browser-emulator"));
const hero_1 = require("@stag-org/hero");
const hero_core_1 = __importDefault(require("@stag-org/hero-core"));
const execute_js_plugin_1 = __importDefault(require("@stag-org/execute-js-plugin"));
const hero_2 = __importStar(require("@stag-org/hero"));
const TransportBridge_1 = __importDefault(require("@stag-org/net/lib/TransportBridge"));
async function run() {
    hero_core_1.default.defaultUnblockedPlugins = [default_browser_emulator_1.default];
    hero_core_1.default.use(execute_js_plugin_1.default);
    const bridge = new TransportBridge_1.default();
    const connectionToCore = new hero_1.ConnectionToHeroCore(bridge.transportToCore);
    const heroCore = new hero_core_1.default();
    heroCore.addConnection(bridge.transportToClient);
    const hero = new hero_2.default({ connectionToCore });
    await hero.goto('https://example.org/');
    await hero.waitForPaintingStable();
    console.log('\n-- PRINTING location.href ---------');
    console.log(await hero.url);
    const outerHtml = await hero.document.documentElement.outerHTML;
    const linkElement = hero.document.querySelector('a');
    console.log('-- PRINTING outerHTML of link ---------------');
    console.log(outerHtml);
    console.log('OUTPUT from https://example.org', {
        outerHtml,
        title: await hero.document.title,
        intro: await hero.document.querySelector('p').textContent,
        linkTag: await linkElement.outerHTML,
    });
    console.log('-------------------------------------');
    await linkElement.$click();
    await hero.waitForLocation(hero_2.LocationTrigger.change);
    console.log('NEW LOCATION: ', await hero.document.location.href);
    console.log('-------------------------------------');
    await hero.close();
    await heroCore.close();
}
run().catch(error => console.log(error));
//# sourceMappingURL=plugin.js.map
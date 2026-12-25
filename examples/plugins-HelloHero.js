"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const hero_1 = __importDefault(require("@stag-org/hero"));
const hero_plugin_utils_1 = require("@stag-org/hero-plugin-utils");
// NOTE: start a Hero Core on this machine first (`pnpm exec hero-core start`, from
// @stag-org/hero-core): new Hero() then finds it with no options. Or import Hero from
// @stag-org/hero-playground to run Core in this process.
class ClientHelloPlugin extends hero_plugin_utils_1.ClientPlugin {
    async onHero(hero, sendToCore) {
        console.log('Hello Hero %s', await hero.sessionId);
    }
}
ClientHelloPlugin.id = 'client-hello-plugin';
exports.default = ClientHelloPlugin;
(async function main() {
    const hero = new hero_1.default();
    hero.use(ClientHelloPlugin);
    await hero.goto('https://ulixee.org');
    await hero.activeTab.waitForPaintingStable();
    await hero.close();
})();
//# sourceMappingURL=plugins-HelloHero.js.map
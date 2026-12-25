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
const hero_core_1 = __importDefault(require("@stag-org/hero-core"));
const hero_playground_1 = __importDefault(require("@stag-org/hero-playground"));
const Path = __importStar(require("path"));
// NOTE: the plugin has to run in Core too, so this example runs Core in the same process with
// @stag-org/hero-playground.
async function run() {
    // For security, need to explicitly activate dynamic loading to allow Core to load a random path.
    hero_core_1.default.allowDynamicPluginLoading = true;
    const hero = new hero_playground_1.default();
    hero.use(Path.join(__dirname, 'plugins-EchoClasses.js'));
    /**
     * Or install into Core and client
     * Core.use(require('./plugin-echo-classes'));
     * hero.use(require('./plugin-echo-classes'));
     **/
    await hero.goto('https://example.org/');
    await hero.waitForPaintingStable();
    const result = await hero.echo('Echo', 1, 2, 3, true);
    console.log('Echo result', {
        sent: ['Echo', 1, 2, 3, true],
        result,
    });
    await hero.close();
    await hero_core_1.default.shutdown();
}
run().catch(error => console.log(error));
//# sourceMappingURL=plugins-EchoExample.js.map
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
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HeroReplay = exports.Core = void 0;
require("@stag-org/commons/lib/SourceMapSupport");
const hero_1 = __importStar(require("@stag-org/hero"));
const hero_core_1 = __importDefault(require("@stag-org/hero-core"));
exports.Core = hero_core_1.default;
const TransportBridge_1 = __importDefault(require("@stag-org/net/lib/TransportBridge"));
__exportStar(require("@stag-org/hero"), exports);
let current;
const users = new WeakMap();
function initCore() {
    if (current)
        return current;
    const core = new hero_core_1.default();
    current = core;
    core.on('browser-has-no-open-windows', ({ browser }) => browser.close());
    core.once('close', () => {
        if (current === core)
            current = undefined;
    });
    core.once('all-browsers-closed', () => core.close());
    return core;
}
class Hero extends hero_1.default {
    constructor(createOptions = {}) {
        const transportBridge = new TransportBridge_1.default();
        const connectionToCore = new hero_1.ConnectionToHeroCore(transportBridge.transportToCore);
        // the bridge connects this script to the Core it started, in this process
        const core = initCore();
        core.addConnection(transportBridge.transportToClient, { trusted: true });
        super({ ...createOptions, connectionToCore });
        this.bridgeConnection = connectionToCore;
        this.playgroundCore = core;
        users.set(core, (users.get(core) ?? 0) + 1);
    }
    close() {
        this.closingPlayground ??= super
            .close()
            .finally(() => this.bridgeConnection.disconnect())
            .finally(async () => {
            const core = this.playgroundCore;
            const remaining = (users.get(core) ?? 1) - 1;
            users.set(core, remaining);
            if (!remaining) {
                if (current === core)
                    current = undefined;
                await core.close();
            }
        });
        return this.closingPlayground;
    }
}
exports.default = Hero;
class HeroReplay extends hero_1.HeroReplay {
    constructor(options) {
        // Explicit connections and existing clients keep their own lifecycle.
        super('hero' in options || ('connectionToCore' in options && options.connectionToCore)
            ? options
            : { hero: new Hero({ ...options }) });
    }
}
exports.HeroReplay = HeroReplay;
//# sourceMappingURL=index.js.map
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
const hero_1 = __importStar(require("@stag-org/hero"));
const TransportBridge_1 = __importDefault(require("@stag-org/net/lib/TransportBridge"));
let core;
class TestHero extends hero_1.default {
    constructor(createOptions = {}) {
        createOptions.connectionToCore ??= TestHero.getDirectConnectionToCore();
        super(createOptions);
    }
    static getDirectConnectionToCore() {
        const bridge = new TransportBridge_1.default();
        core ??= new hero_core_1.default();
        core.addConnection(bridge.transportToClient);
        return new hero_1.ConnectionToHeroCore(bridge.transportToCore);
    }
}
exports.default = TestHero;
//# sourceMappingURL=TestHero.js.map
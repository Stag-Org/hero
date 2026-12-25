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
require("@stag-org/commons/lib/SourceMapSupport");
const ShutdownHandler_1 = __importDefault(require("@stag-org/commons/lib/ShutdownHandler"));
const hero_core_1 = __importStar(require("@stag-org/hero-core"));
const crypto_1 = require("crypto");
/**
 * A simple Hero Core server. Clients connect with:
 *
 *   new Hero({ connectionToCore: { host: '<address>', authToken: '<token>' } })
 *
 * Set HERO_CORE_AUTH_TOKEN to choose the token; otherwise one is generated and printed.
 * The server listens on 127.0.0.1 unless HERO_CORE_HOST is set.
 */
(async () => {
    const port = parseInt(process.argv[2] ?? '1337', 10);
    const authToken = process.env.HERO_CORE_AUTH_TOKEN ?? (0, crypto_1.randomBytes)(24).toString('base64url');
    const core = await hero_core_1.default.start();
    const server = new hero_core_1.CoreServer(core, {
        authToken,
        port,
        host: process.env.HERO_CORE_HOST ?? '127.0.0.1',
    });
    const address = await server.listen();
    ShutdownHandler_1.default.register(async () => {
        await server.close();
        await hero_core_1.default.shutdown();
    });
    console.log('Started Hero Core at %s', address);
    if (!process.env.HERO_CORE_AUTH_TOKEN)
        console.log('Clients connect with authToken %s', authToken);
})().catch(console.error);
//# sourceMappingURL=server.js.map
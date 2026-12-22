"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("@stag-org/commons/lib/SourceMapSupport");
const ShutdownHandler_1 = require("@stag-org/commons/lib/ShutdownHandler");
const hero_core_1 = require("@stag-org/hero-core");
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
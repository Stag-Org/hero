#!/usr/bin/env node
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/* eslint-disable no-console, eslint-comments/disable-enable-pair */
require("@stag-org/commons/lib/SourceMapSupport");
const hosts_1 = require("@stag-org/commons/config/hosts");
const ShutdownHandler_1 = require("@stag-org/commons/lib/ShutdownHandler");
const crypto_1 = require("crypto");
const index_1 = require("../index");
const { version } = require('../package.json');
const usage = `Usage: hero-core start [--port <port>] [--host <address>]

Starts a Hero Core with a CoreServer and registers it for this machine, so a Hero script
(new Hero() with no connectionToCore) finds it. Stop it with Ctrl+C.

  --port   port to listen on (default 1818)
  --host   address to listen on (default 127.0.0.1, so only this machine can connect)

The token clients need is HERO_CORE_AUTH_TOKEN if set, otherwise a new random one. It's saved with
the address in Hero's hosts file, readable only by this user.`;
function readArgs(argv) {
    const [command, ...rest] = argv;
    if (command !== 'start')
        return null;
    const options = { port: 1818, host: '127.0.0.1' };
    for (let i = 0; i < rest.length; i += 2) {
        const [flag, value] = [rest[i], rest[i + 1]];
        if (flag === '--port' && /^\d+$/.test(value ?? ''))
            options.port = Number(value);
        else if (flag === '--host' && value)
            options.host = value;
        else
            return null;
    }
    return options;
}
async function start() {
    const args = readArgs(process.argv.slice(2));
    if (!args) {
        console.log(usage);
        process.exitCode = 1;
        return;
    }
    const authToken = process.env.HERO_CORE_AUTH_TOKEN ?? (0, crypto_1.randomBytes)(32).toString('base64url');
    const core = await index_1.default.start();
    const server = new index_1.CoreServer(core, { authToken, ...args });
    const address = await server.listen();
    // clients on this machine connect through localhost, whatever address the server listens on
    const localHost = `localhost:${address.slice(address.lastIndexOf(':') + 1)}`;
    const hosts = hosts_1.default.global;
    hosts.setVersionHost(version, localHost, authToken);
    ShutdownHandler_1.default.register(async () => {
        // only remove the entry if it's still this server's
        if (hosts_1.default.global.getVersionHostConfig(version)?.authToken === authToken) {
            hosts_1.default.global.setVersionHost(version, null);
        }
        await server.close();
        await index_1.default.shutdown();
    });
    console.log(`Hero Core ${version} is listening on ${address}.`);
    console.log(`Hero scripts on this machine connect to it with no options. Stop it with Ctrl+C.`);
}
start().catch(error => {
    console.error(error);
    process.exit(1);
});
//# sourceMappingURL=hero-core.js.map
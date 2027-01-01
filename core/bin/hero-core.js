#!/usr/bin/env node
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
const hosts_1 = __importDefault(require("@stag-org/commons/config/hosts"));
const ShutdownHandler_1 = __importDefault(require("@stag-org/commons/lib/ShutdownHandler"));
const crypto_1 = require("crypto");
const index_1 = __importStar(require("../index"));
const { version } = require('../package.json');
const usage = `Usage: hero-core start [--port <port>] [--host <address>]

Starts a Hero Core with a CoreServer and registers it for this machine, so a Hero script
(new Hero() with no connectionToCore) finds it. Stop it with Ctrl+C.

  --port   port to listen on (default 1818)
  --host   address to listen on (default 127.0.0.1, so only this machine can connect)

The token clients need is HERO_CORE_AUTH_TOKEN if set, otherwise a new random one. It's saved with
the address in Hero's hosts file, readable only by this user.

Core's settings are environment variables of this command. Its clients connect over the network,
so these switches (off by default) are the way to allow them more:

  ULX_ALLOW_CLIENT_LAUNCH_OPTIONS=true                   clients choose how Chrome launches
  ULX_ALLOW_ANY_NAVIGATION_SCHEME=true                   tabs open any url scheme, such as file:
  ULX_ALLOW_DYNAMIC_PLUGIN_LOADING=true                  clients load Core plugins by name or path
  ULX_ALLOW_SESSION_DB_DIRECTORY_OUTSIDE_DATA_DIR=true   session databases outside the data directory
  ULX_ALLOW_EXTENSIONS_OUTSIDE_DATA_DIR=true             extensions outside the data directory
  ULX_ALLOW_SESSION_ACCESS_FROM_ANY_CONNECTION=true      any client uses any session, without its token

For example: ULX_NO_CHROME_SANDBOX=true pnpm exec hero-core start. See
docs/overview/configuration.md in the Hero repository.`;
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
    // A wildcard listen address is not a client destination.
    const localHost = address.replace(/^0\.0\.0\.0:/, '127.0.0.1:').replace(/^\[::\]:/, '[::1]:');
    const hosts = hosts_1.default.global;
    hosts.setVersionHost(version, localHost, authToken);
    // The CLI owns shutdown order. Stop advertising and accepting clients before
    // closing Core, even when cleanup of an earlier step fails.
    ShutdownHandler_1.default.unregister(index_1.default.shutdown);
    ShutdownHandler_1.default.register(async () => {
        try {
            if (hosts_1.default.global.getVersionHostConfig(version)?.authToken === authToken) {
                hosts_1.default.global.setVersionHost(version, null);
            }
        }
        finally {
            try {
                await server.close();
            }
            finally {
                await index_1.default.shutdown();
            }
        }
    });
    console.log(`Hero Core ${version} is listening on ${address}.`);
    console.log(`Hero scripts on this machine connect to it with no options. Stop it with Ctrl+C.`);
}
start().catch(error => {
    console.error(error);
    process.exit(1);
});
//# sourceMappingURL=hero-core.js.map
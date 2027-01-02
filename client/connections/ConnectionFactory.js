"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const hosts_1 = __importDefault(require("@stag-org/commons/config/hosts"));
const ShutdownHandler_1 = __importDefault(require("@stag-org/commons/lib/ShutdownHandler"));
const net_1 = require("@stag-org/net");
const ConnectionToHeroCore_1 = __importDefault(require("./ConnectionToHeroCore"));
const { version } = require('../package.json');
// Ulixee Hero looked for Ulixee Cloud (@ulixee/cloud) here: when the package was installed but no
// Cloud had registered a Core for this version, it told the user to run `npx @ulixee/cloud start`, and
// when Cores for other versions were registered, it told them to install @ulixee/cloud. Ulixee's
// platform, which Cloud belongs to, isn't maintained, and its Cloud runs Ulixee's own Hero Core
// (2.0.0-alpha.34), which a @stag-org client doesn't treat as compatible. So this fork no longer looks
// for it or recommends it. The hosts file (UlixeeHostsConfig) is still read: a Core registered there
// for a compatible version is still used. See docs/futures/cloud.md for what may replace Cloud.
const noCoreRemedy = `Start a Hero Core and connect to it, or run Core in the same process:

- Start a CoreServer (see examples/server.ts) and pass its address:
    new Hero({ connectionToCore: { host: 'localhost:1337', authToken } })
  or set HERO_CORE_HOST and HERO_CORE_AUTH_TOKEN, and create Hero with no connectionToCore.
- Or run \`pnpm exec hero-core start\` (from @stag-org/hero-core) on this machine: Hero then finds it with no options.
- Or use @stag-org/hero-playground, which runs Hero Core inside your script.`;
class ConnectionFactory {
    static createConnection(options, callsiteLocator) {
        if (options instanceof ConnectionToHeroCore_1.default) {
            // NOTE: don't run connect on an instance
            return options;
        }
        let connection;
        if (options.host) {
            const host = Promise.resolve(options.host).then(ConnectionToHeroCore_1.default.resolveHost);
            const transport = new net_1.WsTransportToCore(host, {
                authToken: options.authToken,
                maxResponseBytes: options.maxResponseBytes,
            });
            connection = new ConnectionToHeroCore_1.default(transport, { ...options, version }, callsiteLocator);
        }
        else if (process.env.HERO_CORE_HOST) {
            // a remote Core named by the environment (for example the development Core service, #153)
            const host = ConnectionToHeroCore_1.default.resolveHost(process.env.HERO_CORE_HOST);
            const transport = new net_1.WsTransportToCore(host, {
                authToken: options.authToken ?? process.env.HERO_CORE_AUTH_TOKEN,
                maxResponseBytes: options.maxResponseBytes,
            });
            connection = new ConnectionToHeroCore_1.default(transport, { ...options, version }, callsiteLocator);
        }
        else {
            const hostConfig = hosts_1.default.global.getVersionHostConfig(version);
            if (hostConfig) {
                // `hero-core start` registers its address and token here
                const transport = new net_1.WsTransportToCore(ConnectionToHeroCore_1.default.resolveHost(hostConfig.host), {
                    authToken: options.authToken ?? hostConfig.authToken,
                    maxResponseBytes: options.maxResponseBytes,
                });
                connection = new ConnectionToHeroCore_1.default(transport, { ...options, version }, callsiteLocator);
            }
            else if (hosts_1.default.global.hasHosts()) {
                throw new Error(`Your script is using version ${version} of Hero. A compatible Hero Core was not found on localhost: the Cores registered on this machine are for other versions.\n\n${noCoreRemedy}`);
            }
        }
        if (!connection) {
            throw new Error(`Hero Core could not be found locally.\n\n${noCoreRemedy}`);
        }
        const closeFn = () => connection.disconnect();
        ShutdownHandler_1.default.register(closeFn);
        connection.once('disconnected', () => ShutdownHandler_1.default.unregister(closeFn));
        return connection;
    }
}
exports.default = ConnectionFactory;
//# sourceMappingURL=ConnectionFactory.js.map
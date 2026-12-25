"use strict";
/** biome-ignore-all lint/correctness/noUndeclaredDependencies: runs in the Docker image, which installs the Hero packages it loads */
/** biome-ignore-all lint/suspicious/noConsole: a command-line script: the console is its output */
// Hero Core as a service: CoreServer on 0.0.0.0:1818 (in the container), for clients that connect with
// connectionToCore: { host, authToken }. Logs are JSON lines on stdout. See docker/README.md (#153).
//
//   HERO_CORE_AUTH_TOKEN       required, at least 32 characters
//   HERO_CORE_HOST             address to listen on (default 0.0.0.0)
//   HERO_CORE_PORT             port (default 1818)
//   HERO_CORE_ALLOWED_ORIGINS  comma-separated browser origins allowed to connect (default none)
const HeroCore = require('@stag-org/hero-core').default;
const { CoreServer } = require('@stag-org/hero-core');
const minTokenLength = 32;
function logLine(event, data = {}) {
    console.log(JSON.stringify({ time: new Date().toISOString(), event, ...data }));
}
function readConfig(env) {
    const authToken = env.HERO_CORE_AUTH_TOKEN ?? '';
    if (authToken.length < minTokenLength) {
        throw new Error(`HERO_CORE_AUTH_TOKEN must be set to at least ${minTokenLength} characters.`);
    }
    const port = Number(env.HERO_CORE_PORT ?? 1818);
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error(`HERO_CORE_PORT is not a port: ${env.HERO_CORE_PORT}`);
    }
    return {
        authToken,
        port,
        host: env.HERO_CORE_HOST || '0.0.0.0',
        allowedOrigins: (env.HERO_CORE_ALLOWED_ORIGINS ?? '')
            .split(',')
            .map(x => x.trim())
            .filter(Boolean),
    };
}
async function main() {
    let config;
    try {
        config = readConfig(process.env);
    }
    catch (error) {
        logLine('refused-to-start', { reason: error.message });
        process.exit(1);
    }
    // this process handles SIGTERM itself, below, so Core doesn't exit before the server has closed
    const core = await HeroCore.start({ shouldShutdownOnSignals: false });
    const server = new CoreServer(core, config);
    const address = await server.listen();
    logLine('started', {
        address,
        displayMode: process.env.ULX_DISPLAY_MODE ?? 'headless',
        allowedOrigins: config.allowedOrigins,
    });
    const stats = setInterval(() => {
        logLine('stats', {
            connections: core.connections.size,
            activeSessions: core.pool.activeAgentsCount,
        });
    }, 60e3).unref();
    let closing = false;
    const close = async (signal) => {
        if (closing)
            return;
        closing = true;
        clearInterval(stats);
        logLine('stopping', { signal });
        try {
            await server.close();
            await HeroCore.shutdown();
            logLine('stopped');
            process.exit(0);
        }
        catch (error) {
            logLine('stop-failed', { error: String(error?.stack ?? error) });
            process.exit(1);
        }
    };
    process.once('SIGTERM', () => close('SIGTERM'));
    process.once('SIGINT', () => close('SIGINT'));
}
if (require.main === module) {
    main().catch(error => {
        logLine('crashed', { error: String(error?.stack ?? error) });
        process.exit(1);
    });
}
module.exports = { readConfig };
//# sourceMappingURL=server.js.map
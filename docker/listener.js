"use strict";
function listener(env) {
    const host = env.HERO_CORE_HOST?.trim() || '0.0.0.0';
    const port = Number(env.HERO_CORE_PORT?.trim() || 1818);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
        throw new Error('Invalid HERO_CORE_PORT');
    const target = host === '0.0.0.0' ? '127.0.0.1' : host === '::' ? '::1' : host;
    const hostname = target.includes(':') ? '[' + target + ']' : target;
    return { host, port, url: 'ws://' + hostname + ':' + port };
}
module.exports = listener;
//# sourceMappingURL=listener.js.map
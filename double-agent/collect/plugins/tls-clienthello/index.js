"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Plugin_1 = require("@double-agent/collect/lib/Plugin");
// Chrome shuffles its TLS extensions on every connection (since Chrome 110). The page is loaded this many times,
// each over a new connection, so the analyzer can tell a shuffled order from a fixed one.
const connectionCount = 3;
class TlsClienthelloPlugin extends Plugin_1.default {
    initialize() {
        this.registerRoute('tls', '/', this.save);
        const pages = [];
        for (let i = 0; i < connectionCount; i += 1)
            pages.push({ route: this.routes.tls['/'] });
        this.registerPages(...pages);
        // over time, each session's ClientHello must stay the claimed browser's
        this.registerPagesOverTime({ route: this.routes.tls['/'] });
    }
    async save(ctx) {
        const { clientHello } = ctx.req;
        // the first connection's ClientHello is the one every check reads
        const profileData = ctx.session.getPluginProfileData(this, {
            clientHello,
            connections: [],
        });
        profileData.connections.push({
            extensions: clientHello?.extensions?.map(x => x.decimal) ?? [],
            ja4: clientHello?.ja4,
        });
        ctx.session.savePluginProfileData(this, profileData, {
            keepInMemory: profileData.connections.length < connectionCount,
        });
        const html = '<!DOCTYPE html><html><body>Done</body></html>';
        // close the connection, so the next page makes a new one (and sends a new ClientHello)
        ctx.res.end(html, {
            'Content-Type': 'text/html',
            Connection: 'close',
        });
    }
}
exports.default = TlsClienthelloPlugin;
//# sourceMappingURL=index.js.map
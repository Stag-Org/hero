"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isConnectionForSession = isConnectionForSession;
const Plugin_1 = require("@double-agent/collect/lib/Plugin");
const Document_1 = require("@double-agent/collect/lib/Document");
const index_1 = require("@double-agent/config/index");
const { MainDomain } = index_1.default.collect.domains;
class Http2SessionPlugin extends Plugin_1.default {
    initialize() {
        this.registerRoute('http2', '/', this.load);
        this.registerRoute('http2', '/wait', this.wait);
        this.registerRoute('http2', '/wait2', this.wait);
        this.registerPages({
            route: this.routes.http2['/wait'],
            domain: MainDomain,
            waitForReady: true,
        }, {
            route: this.routes.http2['/wait2'],
            domain: MainDomain,
            waitForReady: true,
        }, {
            route: this.routes.http2['/'],
            domain: MainDomain,
            waitForReady: true,
        });
        // over time, each session's SETTINGS and frames must stay the claimed browser's
        this.registerPagesOverTime({
            route: this.routes.http2['/'],
            domain: MainDomain,
            waitForReady: true,
        });
    }
    async load(ctx) {
        this.saveSessions(ctx);
        const document = new Document_1.default(ctx);
        document.addNextPageClick();
        ctx.res.end(document.html);
    }
    async wait(ctx) {
        this.saveSessions(ctx);
        const document = new Document_1.default(ctx);
        document.addNextPageClick();
        // https://github.com/chromium/chromium/blob/99314be8152e688bafbbf9a615536bdbb289ea87/net/spdy/spdy_session.cc#L92
        document.injectBodyTag(`<script type="text/javascript">
         // give 10 seconds for ping to run
         const wait = new Promise(resolve => {
          setTimeout(() => resolve(), 10000);
        });
        window.pageQueue.push(wait);
    </script>`);
        ctx.res.end(document.html);
    }
    saveSessions(ctx) {
        const server = ctx.server;
        const id = ctx.session.id;
        const profileData = {
            sessions: [],
        };
        for (const session of server.sessions) {
            const isMatch = isConnectionForSession(session, id);
            if (isMatch) {
                profileData.sessions.push({
                    activity: session.activity,
                    id: session.id,
                    origins: session.session.originSet,
                });
            }
        }
        ctx.session.savePluginProfileData(this, profileData);
    }
}
exports.default = Http2SessionPlugin;
/**
 * Whether a connection carried requests for this collect session. Compares whole session ids: a substring match
 * let session "1" claim the connections of sessions "10" to "19" (#227).
 */
function isConnectionForSession(connection, sessionId) {
    if (connection.sessionIds?.has(sessionId))
        return true;
    return connection.activity.some(x => {
        const path = x.data?.path;
        if (!path)
            return false;
        return new URLSearchParams(path.split('?')[1] ?? '').get('sessionId') === sessionId;
    });
}
//# sourceMappingURL=index.js.map
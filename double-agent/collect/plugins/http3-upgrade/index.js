"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("@double-agent/config");
const Plugin_1 = require("@double-agent/collect/lib/Plugin");
const Document_1 = require("@double-agent/collect/lib/Document");
const UdpProbeServer_1 = require("@double-agent/collect/lib/UdpProbeServer");
/**
 * Real Chrome switches to HTTP/3 with a site that advertises it (`alt-svc: h3`), on direct connections and with a
 * certificate from a public root. The page advertises HTTP/3 on the UDP probe port (STUN_PORT), requests a few
 * resources, and records whether a QUIC Initial packet came from the page's address. Nothing answers, so the browser
 * stays on TCP. A browser behind a proxy never tries (docs/decisions/http3.md), so a missing attempt only means
 * something for a direct connection. Without STUN_PORT the plugin has no pages.
 */
class Http3UpgradePlugin extends Plugin_1.default {
    constructor() {
        super(...arguments);
        this.pageTimeBySessionId = new Map();
    }
    initialize() {
        const { stunPort } = config_1.default.collect;
        if (!stunPort)
            return;
        this.udpServer = UdpProbeServer_1.default.shared(stunPort);
        this.registerRoute('https', '/', this.loadPage);
        this.registerRoute('https', '/resource', this.sendResource);
        this.registerRoute('https', '/save', this.save);
        this.registerPages({ route: this.routes.https['/'], waitForReady: true });
    }
    async stop() {
        await super.stop();
        await UdpProbeServer_1.default.stopShared();
    }
    async closeServersForSession(sessionId) {
        await super.closeServersForSession(sessionId);
        this.pageTimeBySessionId.delete(sessionId);
    }
    advertise(ctx) {
        ctx.res.setHeader('alt-svc', `h3=":${config_1.default.collect.stunPort}"; ma=3600`);
    }
    async loadPage(ctx) {
        this.pageTimeBySessionId.set(ctx.session.id, Date.now());
        this.advertise(ctx);
        const document = new Document_1.default(ctx);
        document.injectBodyTag(`
<script type="text/javascript">
(function http3Probe() {
  async function requestResources() {
    // Chrome tries the alternative service on the requests after the one that advertised it
    for (let i = 0; i < 4; i += 1) {
      await new Promise(resolve => setTimeout(resolve, 500));
      await fetch('${ctx.buildUrl('/resource')}?i=' + i, { cache: 'no-store' }).catch(() => null);
    }
    return fetch('${ctx.buildUrl('/save')}', { method: 'POST' });
  }
  window.pageQueue.push(requestResources().catch(console.error));
})();
</script>`);
        ctx.res.end(document.html);
    }
    sendResource(ctx) {
        this.advertise(ctx);
        ctx.res.setHeader('content-type', 'text/plain');
        ctx.res.end('ok');
    }
    async save(ctx) {
        const udpServer = await this.udpServer;
        const remoteAddress = ctx.requestDetails.remoteAddress;
        const address = remoteAddress.slice(0, remoteAddress.lastIndexOf(':')).replace(/^::ffff:/, '');
        const since = this.pageTimeBySessionId.get(ctx.session.id) ?? 0;
        this.pageTimeBySessionId.delete(ctx.session.id);
        const quicVersion = udpServer?.quicAttemptFrom(address, since);
        const profile = ctx.session.getPluginProfileData(this, {});
        profile.https = { attempted: !!quicVersion, ...(quicVersion ? { quicVersion } : {}) };
        ctx.session.savePluginProfileData(this, profile);
        ctx.res.setHeader('content-type', 'text/plain');
        ctx.res.end('ok');
    }
}
exports.default = Http3UpgradePlugin;
//# sourceMappingURL=index.js.map
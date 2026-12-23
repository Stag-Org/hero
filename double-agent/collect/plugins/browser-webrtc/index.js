"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("@double-agent/config");
const Plugin_1 = require("@double-agent/collect/lib/Plugin");
const Document_1 = require("@double-agent/collect/lib/Document");
const UdpProbeServer_1 = require("@double-agent/collect/lib/UdpProbeServer");
const parseCandidate_1 = require("./lib/parseCandidate");
const script_1 = require("./script");
/**
 * Gathers the page's ICE candidates. Behind a proxy, a browser's UDP still leaves from its own host, so the public
 * address a STUN server reports can differ from the address the page's requests come from. DoubleAgent runs its own
 * STUN server when STUN_PORT is set (it also sees the address a page's JavaScript can't change), else asks Google's.
 */
class BrowserWebRtcPlugin extends Plugin_1.default {
    initialize() {
        const { stunPort } = config_1.default.collect;
        if (stunPort)
            this.stunServer = UdpProbeServer_1.default.shared(stunPort);
        this.registerRoute('https', '/', this.loadScript);
        this.registerRoute('https', '/save', this.save);
        this.registerPages({ route: this.routes.https['/'], waitForReady: true });
    }
    async stop() {
        await super.stop();
        await UdpProbeServer_1.default.stopShared();
    }
    async loadScript(ctx) {
        const stunServer = await this.stunServer;
        const { stunPort, domains } = config_1.default.collect;
        const stunUrls = stunServer
            ? [`stun:${domains.MainDomain}:${stunPort}`]
            : ['stun:stun.l.google.com:19302'];
        const document = new Document_1.default(ctx);
        document.injectBodyTag((0, script_1.default)(ctx, stunUrls));
        ctx.res.end(document.html);
    }
    async save(ctx) {
        const { gathered = false, candidates = [] } = (ctx.requestDetails.bodyJson ?? {});
        const connectionAddress = (0, parseCandidate_1.addressOf)(ctx.requestDetails.remoteAddress);
        const stunServer = await this.stunServer;
        const profile = ctx.session.getPluginProfileData(this, {});
        profile.https = {
            gathered: !!gathered,
            ...(0, parseCandidate_1.compareCandidates)(Array.isArray(candidates) ? candidates.map(String) : [], connectionAddress, port => stunServer?.sourceOfPort(port)),
        };
        ctx.session.savePluginProfileData(this, profile);
        ctx.res.setHeader('content-type', 'text/plain');
        ctx.res.end('ok');
    }
}
exports.default = BrowserWebRtcPlugin;
//# sourceMappingURL=index.js.map
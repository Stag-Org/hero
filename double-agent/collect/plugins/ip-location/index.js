"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("@double-agent/config");
const Plugin_1 = require("@double-agent/collect/lib/Plugin");
const Document_1 = require("@double-agent/collect/lib/Document");
const compareLocation_1 = require("./lib/compareLocation");
const GeoIpDatabase_1 = require("./lib/GeoIpDatabase");
/**
 * A browser's time zone and languages should fit where its IP address is. Behind a proxy, a browser that keeps its
 * host's settings shows another place's. Needs a city database (DA_GEOIP_DB); without it the plugin has no pages.
 */
class IpLocationPlugin extends Plugin_1.default {
    initialize() {
        const { geoIpDb } = config_1.default.collect;
        if (!geoIpDb)
            return;
        this.database = new GeoIpDatabase_1.default(geoIpDb);
        this.registerRoute('https', '/', this.loadScript);
        this.registerRoute('https', '/save', this.save);
        this.registerPages({ route: this.routes.https['/'], waitForReady: true });
    }
    loadScript(ctx) {
        const document = new Document_1.default(ctx);
        document.injectBodyTag(`
<script type="text/javascript">
(function ipLocationProbe() {
  const locale = {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    timezoneOffset: new Date().getTimezoneOffset(),
    languages: Array.from(navigator.languages || []),
  };
  window.pageQueue.push(
    fetch('${ctx.buildUrl('/save')}', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(locale),
    }).catch(console.error),
  );
})();
</script>`);
        ctx.res.end(document.html);
    }
    async save(ctx) {
        const browser = (ctx.requestDetails.bodyJson ?? {});
        const remoteAddress = ctx.requestDetails.remoteAddress;
        const address = remoteAddress.slice(0, remoteAddress.lastIndexOf(':')).replace(/^::ffff:/, '');
        const ip = await this.database.lookup(address).catch(error => {
            console.log('ip-location: lookup failed', error);
            return null;
        });
        const profile = ctx.session.getPluginProfileData(this, {});
        profile.https = (0, compareLocation_1.compareLocation)(ip, {
            timeZone: typeof browser.timeZone === 'string' ? browser.timeZone : undefined,
            timezoneOffset: Number(browser.timezoneOffset),
            languages: Array.isArray(browser.languages) ? browser.languages.map(String) : [],
        });
        ctx.session.savePluginProfileData(this, profile);
        ctx.res.setHeader('content-type', 'text/plain');
        ctx.res.end('ok');
    }
}
exports.default = IpLocationPlugin;
//# sourceMappingURL=index.js.map
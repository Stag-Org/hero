import Config from '@double-agent/config';
import Plugin from '@double-agent/collect/lib/Plugin';
import IRequestContext from '@double-agent/collect/interfaces/IRequestContext';
import Document from '@double-agent/collect/lib/Document';
import { IProfileData } from './interfaces/IProfile';
import { compareLocation, IBrowserLocale } from './lib/compareLocation';
import GeoIpDatabase from './lib/GeoIpDatabase';

/**
 * A browser's time zone and languages should fit where its IP address is. Behind a proxy, a browser that keeps its
 * host's settings shows another place's. Needs a city database (DA_GEOIP_DB); without it the plugin has no pages.
 */
export default class IpLocationPlugin extends Plugin {
  private database: GeoIpDatabase;

  public initialize() {
    const { geoIpDb } = Config.collect;
    if (!geoIpDb) return;
    this.database = new GeoIpDatabase(geoIpDb);
    this.registerRoute('https', '/', this.loadScript);
    this.registerRoute('https', '/save', this.save);
    this.registerPages({ route: this.routes.https['/'], waitForReady: true });
  }

  private loadScript(ctx: IRequestContext) {
    const document = new Document(ctx);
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

  private async save(ctx: IRequestContext) {
    const browser = (ctx.requestDetails.bodyJson ?? {}) as IBrowserLocale;
    const remoteAddress = ctx.requestDetails.remoteAddress;
    const address = remoteAddress.slice(0, remoteAddress.lastIndexOf(':')).replace(/^::ffff:/, '');
    const ip = await this.database.lookup(address).catch(error => {
      console.log('ip-location: lookup failed', error);
      return null;
    });
    const profile = ctx.session.getPluginProfileData<IProfileData>(this, {});
    profile.https = compareLocation(ip, {
      timeZone: typeof browser.timeZone === 'string' ? browser.timeZone : undefined,
      timezoneOffset: Number(browser.timezoneOffset),
      languages: Array.isArray(browser.languages) ? browser.languages.map(String) : [],
    });
    ctx.session.savePluginProfileData(this, profile);
    ctx.res.setHeader('content-type', 'text/plain');
    ctx.res.end('ok');
  }
}

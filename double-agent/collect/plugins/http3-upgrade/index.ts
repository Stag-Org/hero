import Config from '@double-agent/config';
import Plugin from '@double-agent/collect/lib/Plugin';
import IRequestContext from '@double-agent/collect/interfaces/IRequestContext';
import Document from '@double-agent/collect/lib/Document';
import UdpProbeServer from '@double-agent/collect/lib/UdpProbeServer';
import { IProfileData } from './interfaces/IProfile';

/**
 * Real Chrome switches to HTTP/3 with a site that advertises it (`alt-svc: h3`), on direct connections and with a
 * certificate from a public root. The page advertises HTTP/3 on the UDP probe port (STUN_PORT), requests a few
 * resources, and records whether a QUIC Initial packet came from the page's address. Nothing answers, so the browser
 * stays on TCP. A browser behind a proxy never tries (docs/decisions/http3.md), so a missing attempt only means
 * something for a direct connection. Without STUN_PORT the plugin has no pages.
 */
export default class Http3UpgradePlugin extends Plugin {
  private udpServer: Promise<UdpProbeServer | null>;
  private readonly pageTimeBySessionId = new Map<string, number>();

  public initialize() {
    const { stunPort } = Config.collect;
    if (!stunPort) return;
    this.udpServer = UdpProbeServer.shared(stunPort);
    this.registerRoute('https', '/', this.loadPage);
    this.registerRoute('https', '/resource', this.sendResource);
    this.registerRoute('https', '/save', this.save);
    this.registerPages({ route: this.routes.https['/'], waitForReady: true });
  }

  public override async stop(): Promise<void> {
    await super.stop();
    await UdpProbeServer.stopShared();
  }

  public override async closeServersForSession(sessionId: string): Promise<void> {
    await super.closeServersForSession(sessionId);
    this.pageTimeBySessionId.delete(sessionId);
  }

  private advertise(ctx: IRequestContext): void {
    ctx.res.setHeader('alt-svc', `h3=":${Config.collect.stunPort}"; ma=3600`);
  }

  private async loadPage(ctx: IRequestContext) {
    this.pageTimeBySessionId.set(ctx.session.id, Date.now());
    this.advertise(ctx);
    const document = new Document(ctx);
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

  private sendResource(ctx: IRequestContext) {
    this.advertise(ctx);
    ctx.res.setHeader('content-type', 'text/plain');
    ctx.res.end('ok');
  }

  private async save(ctx: IRequestContext) {
    const udpServer = await this.udpServer;
    const remoteAddress = ctx.requestDetails.remoteAddress;
    const address = remoteAddress.slice(0, remoteAddress.lastIndexOf(':')).replace(/^::ffff:/, '');
    const since = this.pageTimeBySessionId.get(ctx.session.id) ?? 0;
    this.pageTimeBySessionId.delete(ctx.session.id);
    const quicVersion = udpServer?.quicAttemptFrom(address, since);
    const profile = ctx.session.getPluginProfileData<IProfileData>(this, {});
    profile.https = { attempted: !!quicVersion, ...(quicVersion ? { quicVersion } : {}) };
    ctx.session.savePluginProfileData(this, profile);
    ctx.res.setHeader('content-type', 'text/plain');
    ctx.res.end('ok');
  }
}

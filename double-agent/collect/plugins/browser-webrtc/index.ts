import Config from '@double-agent/config';
import Plugin from '@double-agent/collect/lib/Plugin';
import IRequestContext from '@double-agent/collect/interfaces/IRequestContext';
import Document from '@double-agent/collect/lib/Document';
import { IProfileData } from './interfaces/IProfile';
import { addressOf, compareCandidates } from './lib/parseCandidate';
import StunServer from './lib/StunServer';
import script from './script';

/**
 * Gathers the page's ICE candidates. Behind a proxy, a browser's UDP still leaves from its own host, so the public
 * address a STUN server reports can differ from the address the page's requests come from. DoubleAgent runs its own
 * STUN server when STUN_PORT is set (it also sees the address a page's JavaScript can't change), else asks Google's.
 */
export default class BrowserWebRtcPlugin extends Plugin {
  private stunServer: StunServer;
  private stunServerStart: Promise<void>;

  public initialize() {
    const { stunPort } = Config.collect;
    if (stunPort) {
      this.stunServer = new StunServer(stunPort);
      this.stunServerStart = this.stunServer.start().catch(error => {
        console.log('The WebRTC plugin runs without its STUN server', error);
        this.stunServer = null;
      });
    }
    this.registerRoute('https', '/', this.loadScript);
    this.registerRoute('https', '/save', this.save);
    this.registerPages({ route: this.routes.https['/'], waitForReady: true });
  }

  public override async stop(): Promise<void> {
    await super.stop();
    this.stunServer?.stop();
  }

  private async loadScript(ctx: IRequestContext) {
    await this.stunServerStart;
    const { stunPort, domains } = Config.collect;
    const stunUrls = this.stunServer
      ? [`stun:${domains.MainDomain}:${stunPort}`]
      : ['stun:stun.l.google.com:19302'];
    const document = new Document(ctx);
    document.injectBodyTag(script(ctx, stunUrls));
    ctx.res.end(document.html);
  }

  private async save(ctx: IRequestContext) {
    const { gathered = false, candidates = [] } = (ctx.requestDetails.bodyJson ?? {}) as {
      gathered?: boolean;
      candidates?: string[];
    };
    const connectionAddress = addressOf(ctx.requestDetails.remoteAddress);
    const profile = ctx.session.getPluginProfileData<IProfileData>(this, {});
    profile.https = {
      gathered: !!gathered,
      ...compareCandidates(
        Array.isArray(candidates) ? candidates.map(String) : [],
        connectionAddress,
        port => this.stunServer?.sourceOfPort(port),
      ),
    };
    ctx.session.savePluginProfileData(this, profile);
    ctx.res.setHeader('content-type', 'text/plain');
    ctx.res.end('ok');
  }
}

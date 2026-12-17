import Plugin from '@double-agent/collect/lib/Plugin';
import IRequestTlsContext from '@double-agent/collect/interfaces/IRequestTlsContext';
import Document from '@double-agent/collect/lib/Document';
import TlsServerResponse from '@double-agent/tls-server/lib/ServerResponse';
import { IProfileData } from './interfaces/IProfile';

// Chrome shuffles its TLS extensions on every connection (since Chrome 110). The page is loaded this many times,
// each over a new connection, so the analyzer can tell a shuffled order from a fixed one.
const connectionCount = 3;

// The TLS server takes one connection every 5 seconds (it matches OpenSSL's trace to the connection), so each page
// but the last tells the runner it's done only after that.
const millisBeforeNextConnection = 5.5e3;

export default class TlsClienthelloPlugin extends Plugin {
  public initialize() {
    this.registerRoute('tls', '/', this.save);
    const pages = [];
    for (let i = 0; i < connectionCount; i += 1) {
      pages.push({ route: this.routes.tls['/'], waitForReady: i < connectionCount - 1 });
    }
    this.registerPages(...pages);
  }

  public async save(ctx: IRequestTlsContext) {
    const { clientHello } = ctx.req;
    // the first connection's ClientHello is the one every check reads
    const profileData = ctx.session.getPluginProfileData<IProfileData>(this, {
      clientHello,
      connections: [],
    });
    profileData.connections.push({ extensions: clientHello.extensions?.map(x => x.decimal) ?? [] });
    ctx.session.savePluginProfileData<IProfileData>(this, profileData, {
      keepInMemory: profileData.connections.length < connectionCount,
    });

    const readyClass = Document.waitForElementSelector.split('.').pop();
    const html = `<!DOCTYPE html><html><body>Done<script>
setTimeout(() => document.body.classList.add('${readyClass}'), ${millisBeforeNextConnection});
</script></body></html>`;
    // close the connection, so the next page makes a new one (and sends a new ClientHello)
    (ctx.res as unknown as TlsServerResponse).end(html, {
      'Content-Type': 'text/html',
      Connection: 'close',
    });
  }
}

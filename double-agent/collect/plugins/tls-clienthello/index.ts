import Plugin from '@double-agent/collect/lib/Plugin';
import IRequestTlsContext from '@double-agent/collect/interfaces/IRequestTlsContext';
import TlsServerResponse from '@double-agent/tls-server/lib/ServerResponse';
import { IProfileData } from './interfaces/IProfile';

// Chrome shuffles its TLS extensions on every connection (since Chrome 110). The page is loaded this many times,
// each over a new connection, so the analyzer can tell a shuffled order from a fixed one.
const connectionCount = 3;

export default class TlsClienthelloPlugin extends Plugin {
  public initialize() {
    this.registerRoute('tls', '/', this.save);
    const pages = [];
    for (let i = 0; i < connectionCount; i += 1) pages.push({ route: this.routes.tls['/'] });
    this.registerPages(...pages);
    // over time, each session's ClientHello must stay the claimed browser's
    this.registerPagesOverTime({ route: this.routes.tls['/'] });
  }

  public async save(ctx: IRequestTlsContext) {
    const { clientHello } = ctx.req;
    // the first connection's ClientHello is the one every check reads
    const profileData = ctx.session.getPluginProfileData<IProfileData>(this, {
      clientHello,
      connections: [],
    });
    profileData.connections.push({
      extensions: clientHello?.extensions?.map(x => x.decimal) ?? [],
      ja4: clientHello?.ja4,
    });
    ctx.session.savePluginProfileData<IProfileData>(this, profileData, {
      keepInMemory: profileData.connections.length < connectionCount,
    });

    const html = '<!DOCTYPE html><html><body>Done</body></html>';
    // close the connection, so the next page makes a new one (and sends a new ClientHello)
    (ctx.res as unknown as TlsServerResponse).end(html, {
      'Content-Type': 'text/html',
      Connection: 'close',
    });
  }
}

import Plugin from '@double-agent/collect/lib/Plugin';
/**
 * Real Chrome switches to HTTP/3 with a site that advertises it (`alt-svc: h3`), on direct connections and with a
 * certificate from a public root. The page advertises HTTP/3 on the UDP probe port (STUN_PORT), requests a few
 * resources, and records whether a QUIC Initial packet came from the page's address. Nothing answers, so the browser
 * stays on TCP. A browser behind a proxy never tries (docs/decisions/http3.md), so a missing attempt only means
 * something for a direct connection. Without STUN_PORT the plugin has no pages.
 */
export default class Http3UpgradePlugin extends Plugin {
    private udpServer;
    private readonly pageTimeBySessionId;
    initialize(): void;
    stop(): Promise<void>;
    closeServersForSession(sessionId: string): Promise<void>;
    private advertise;
    private loadPage;
    private sendResource;
    private save;
}

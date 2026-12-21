import Plugin from '@double-agent/collect/lib/Plugin';
/**
 * Gathers the page's ICE candidates. Behind a proxy, a browser's UDP still leaves from its own host, so the public
 * address a STUN server reports can differ from the address the page's requests come from. DoubleAgent runs its own
 * STUN server when STUN_PORT is set (it also sees the address a page's JavaScript can't change), else asks Google's.
 */
export default class BrowserWebRtcPlugin extends Plugin {
    private stunServer;
    initialize(): void;
    stop(): Promise<void>;
    private loadScript;
    private save;
}

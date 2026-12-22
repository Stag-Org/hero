import Plugin from '@double-agent/analyze/lib/Plugin';
import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
import IWebRtcProfile from '@double-agent/collect-browser-webrtc/interfaces/IProfile';
/**
 * A browser's WebRTC traffic leaves from its own host even when its requests go through a proxy. The public address
 * STUN reports must be the connection's, and the address DoubleAgent's STUN server saw must be the one the page read
 * (a page script can rewrite the candidates, not the packets). Chrome shows local addresses only as .local names.
 */
export default class BrowserWebRtc extends Plugin {
    initialize(profiles: IWebRtcProfile[]): void;
    runIndividual(profile: IWebRtcProfile): import("@double-agent/analyze/lib/Plugin").IResultFlag[];
}
export declare function createChecks(profile: IWebRtcProfile): BaseCheck[];

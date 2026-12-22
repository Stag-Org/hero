import Plugin from '@double-agent/analyze/lib/Plugin';
import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
import IHttp3Profile from '@double-agent/collect-http3-upgrade/interfaces/IProfile';
/**
 * Whether the browser tried HTTP/3 after the page advertised it, and with which QUIC version, compared with the
 * reference browser. Real Chrome tries on a direct connection; behind a proxy it never does (docs/decisions/http3.md),
 * so this flags a proxied browser too: read it as "this connection is not a direct one".
 */
export default class Http3Upgrade extends Plugin {
    initialize(profiles: IHttp3Profile[]): void;
    runIndividual(profile: IHttp3Profile): import("@double-agent/analyze/lib/Plugin").IResultFlag[];
}
export declare function createChecks(profile: IHttp3Profile): BaseCheck[];

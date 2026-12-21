import IProfile from '@double-agent/collect-http2-session/interfaces/IProfile';
export default class CheckGenerator {
    readonly checks: any[];
    private readonly profile;
    private readonly userAgentId;
    constructor(profile: IProfile);
}
/**
 * The HTTP/2 fingerprint in the format Akamai published (Shuster and Segal, "Passive Fingerprinting of HTTP/2
 * Clients", Black Hat EU 2017), which many bot-detection vendors log: SETTINGS|WINDOW_UPDATE|PRIORITY|pseudo-headers.
 * Chrome 158: "1:65536;2:0;4:6291456;6:262144|15663105|0|m,a,s,p". Only for profiles collected with the frame tap
 * and the pseudo-header order.
 */
export declare function getAkamaiFingerprint(activity: {
    type: string;
    data?: any;
}[]): string | undefined;

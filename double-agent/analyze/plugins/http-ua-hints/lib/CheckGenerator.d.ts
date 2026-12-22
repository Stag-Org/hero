import IProfile from '@double-agent/collect-http-ua-hints/interfaces/IProfile';
import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
/**
 * Client hints (the sec-ch-* request headers), checked three ways:
 * - which hints each request sends, before and after the page asks for more with Accept-CH;
 * - that the hints agree with the User-Agent header;
 * - that they agree with what the page's script reads from navigator.userAgentData.getHighEntropyValues().
 * Values that differ between machines (viewport, dpr, memory) are compared only as present or not.
 */
export default class CheckGenerator {
    private readonly profile;
    readonly checks: BaseCheck[];
    private readonly userAgentId;
    constructor(profile: IProfile);
    private createHintSetChecks;
    private createUserAgentChecks;
    private createJsChecks;
    private createHeadersMatchJsChecks;
}
export declare function parseBrandList(value: string): {
    brand: string;
    version: string;
}[];

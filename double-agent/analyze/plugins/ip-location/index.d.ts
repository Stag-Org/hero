import Plugin from '@double-agent/analyze/lib/Plugin';
import BaseCheck from '@double-agent/analyze/lib/checks/BaseCheck';
import IIpLocationProfile from '@double-agent/collect-ip-location/interfaces/IProfile';
/**
 * The time zone must be the IP's (or share its UTC offset), and the first language one of the IP country's, or
 * English. The reference browsers' own results don't matter: the expected values are the same for every user agent.
 */
export default class IpLocation extends Plugin {
    initialize(profiles: IIpLocationProfile[]): void;
    runIndividual(profile: IIpLocationProfile): import("@double-agent/analyze/lib/Plugin").IResultFlag[];
}
export declare function createChecks(profile: IIpLocationProfile): BaseCheck[];

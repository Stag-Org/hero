import IHttpResourceLoadDetails from '@stag-org/unblocked-specification/agent/net/IHttpResourceLoadDetails';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import IBrowserData from '../../interfaces/IBrowserData';
import IUserAgentData from '../../interfaces/IUserAgentData';
export default function modifyHeaders(emulationProfile: IEmulationProfile, data: IBrowserData, userAgentData: IUserAgentData, resource: IHttpResourceLoadDetails): boolean;
/**
 * The value of a Sec-CH-UA-* request header for the session's client hints, written the way Chrome writes
 * it. Undefined for other headers. Chrome builds these headers from the same userAgentData (setUserAgent),
 * so this only repairs a request that didn't get them from Chrome.
 */
export declare function clientHintHeaderValue(lowerName: string, userAgentData: IUserAgentData): string;

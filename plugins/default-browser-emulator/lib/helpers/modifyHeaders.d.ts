import IHttpResourceLoadDetails from '@stag-org/unblocked-specification/agent/net/IHttpResourceLoadDetails';
import IResolvedEmulationProfile from '../IResolvedEmulationProfile';
import IBrowserData from '../../interfaces/IBrowserData';
import IUserAgentData from '../../interfaces/IUserAgentData';
export default function modifyHeaders(emulationProfile: IResolvedEmulationProfile, data: IBrowserData, userAgentData: IUserAgentData | null, resource: IHttpResourceLoadDetails): boolean;
/**
 * The value of a Sec-CH-UA-* request header for the session's client hints, written the way Chrome writes
 * it. Undefined for other headers. Chrome builds these headers from the same userAgentData (setUserAgent),
 * so this only repairs a request that didn't get them from Chrome.
 */
export declare function clientHintHeaderValue(lowerName: string, userAgentData: IUserAgentData | null): string | undefined;
/**
 * The value of a device client hint header (memory, pixel ratio, viewport, round trip time) that
 * JavaScript reports for the same device, or undefined for any other header.
 */
export declare function deviceHintHeaderValue(lowerName: string, emulationProfile: IResolvedEmulationProfile): string | undefined;

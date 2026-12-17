import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import IResolvedEmulationProfile from '../IResolvedEmulationProfile';
import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
import IUserAgentData from '../../interfaces/IUserAgentData';
/**
 * Native mode (#45). Headed Chrome needs no user agent override. Headless Chrome reports "HeadlessChrome" in its
 * user agent, so it gets the user agent the same Chrome sends headed on this machine, with this machine's client
 * hints: an override without them empties navigator.userAgentData and the Sec-CH-UA headers. A session with a
 * locale needs the override too, for its Accept-Language header. navigator.platform stays Chrome's own.
 */
export default function setNativeUserAgent(emulationProfile: IResolvedEmulationProfile, devtools: IDevtoolsSession, userAgentData: IUserAgentData | null): Promise<void>;
/**
 * Native mode without a caller's viewport: Chrome's window is left as it is. Its size and place are recorded as
 * the session's viewport, which Hero's records need (eg, each tab's viewport). Nothing is overridden.
 */
export declare function recordNativeViewport(emulationProfile: IResolvedEmulationProfile, page: IPage): Promise<void>;

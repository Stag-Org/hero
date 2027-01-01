import IUserAgentOption from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import IBrowserData, { IDataUserAgentHints } from '../../interfaces/IBrowserData';
import IUserAgentData from '../../interfaces/IUserAgentData';
/**
 * Builds the user agent client hints of a session: the values navigator.userAgentData reports and the
 * Sec-CH-UA-* headers Chrome sends (both come from this one object, see setUserAgent).
 *
 * The values come from what real Chrome reported on the session's operating system
 * (user-agent-hints.json in the emulator data). Only the full version is the session's own, a real stable
 * patch of the major version (see UserAgentOptions).
 */
export default function buildUserAgentData(userAgentOption: IUserAgentOption, data: Pick<IBrowserData, 'windowNavigator' | 'userAgentHints'>): IUserAgentData | null;
/**
 * Chrome's placeholder ("GREASE") brand, eg "Not.A/Brand", "Not?A_Brand", "Not-A.Brand".
 */
export declare function isPlaceholderBrand(brand: string): boolean;
/**
 * Whether a platformVersion is one that Chrome reports for this operating system: three numbers, and on
 * Windows within the range of the Windows release
 * (https://learn.microsoft.com/en-us/microsoft-edge/web-platform/how-to-detect-win11: Windows 10 releases
 * report 1.0.0 to 10.0.0, Windows 11 13.0.0 and above).
 */
export declare function isRealPlatformVersion(userAgentOption: IUserAgentOption, version: string | undefined): version is string;
/**
 * On Windows, the value Chrome reported on the emulated Windows release (the releases of one Windows
 * version share few platformVersions, and old ones are rare). Elsewhere, the session's own value if it
 * is real (macOS: a random real release of that major version), else the collected one.
 */
export declare function choosePlatformVersion(userAgentOption: IUserAgentOption, userAgentHints: IDataUserAgentHints | undefined): string;

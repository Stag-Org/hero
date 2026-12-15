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
export default function buildUserAgentData(
  userAgentOption: IUserAgentOption,
  data: Pick<IBrowserData, 'windowNavigator' | 'userAgentHints'>,
): IUserAgentData | null {
  const navigatorUaData = data.windowNavigator.navigator.userAgentData;
  if (!navigatorUaData) return null;

  const { browserVersion } = userAgentOption;
  const uaFullVersion = `${browserVersion.major}.0.${browserVersion.build}.${browserVersion.patch}`;
  const collected = data.userAgentHints?.jsHighEntropyHints ?? {};

  const brands = [
    navigatorUaData.brands['0'],
    navigatorUaData.brands['1'],
    navigatorUaData.brands['2'],
  ]
    .filter(Boolean)
    .map(x => ({ brand: x.brand._$value as string, version: x.version._$value as string }));

  // Real Chrome gives every real brand (eg "Chromium", "Google Chrome") the same full version, and the
  // placeholder brand (eg "Not.A/Brand") a made-up one. Keep the collected list, order and placeholder, and
  // put in the session's full version.
  let fullVersionList: IUserAgentData['fullVersionList'];
  if (collected.fullVersionList?.length) {
    fullVersionList = collected.fullVersionList.map(x => ({
      brand: x.brand,
      version: x.version === collected.uaFullVersion ? uaFullVersion : x.version,
    }));
  } else {
    fullVersionList = brands.map(x => ({
      brand: x.brand,
      version: isPlaceholderBrand(x.brand) ? `${x.version}.0.0.0` : uaFullVersion,
    }));
  }

  return {
    brands,
    platform: navigatorUaData.platform._$value,
    platformVersion: choosePlatformVersion(userAgentOption, data.userAgentHints),
    uaFullVersion,
    fullVersionList,
    architecture: collected.architecture ?? 'x86',
    bitness: collected.bitness ?? '64',
    model: collected.model ?? '',
    mobile: collected.mobile ?? false,
    wow64: collected.wow64 ?? false,
    // DoubleAgent did not ask for formFactors before Chrome 159 data. Every desktop Chrome reports this.
    formFactors: collected.formFactors ?? ['Desktop'],
  };
}

/**
 * Chrome's placeholder ("GREASE") brand, eg "Not.A/Brand", "Not?A_Brand", "Not-A.Brand".
 */
export function isPlaceholderBrand(brand: string): boolean {
  return /^Not.?A.?Brand$/i.test(brand);
}

/**
 * Whether a platformVersion is one that Chrome reports for this operating system: three numbers, and on
 * Windows within the range of the Windows release
 * (https://learn.microsoft.com/en-us/microsoft-edge/web-platform/how-to-detect-win11: Windows 10 releases
 * report 1.0.0 to 10.0.0, Windows 11 13.0.0 and above).
 */
export function isRealPlatformVersion(
  userAgentOption: IUserAgentOption,
  version: string | undefined,
): version is string {
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) return false;
  if (userAgentOption.operatingSystemCleanName === 'windows') {
    const major = Number(version.split('.')[0]);
    const windowsVersion = userAgentOption.operatingSystemVersion?.major;
    if (windowsVersion === '10') return major >= 1 && major <= 10;
    if (windowsVersion === '11') return major >= 13;
  }
  return true;
}

/**
 * On Windows, the value Chrome reported on the emulated Windows release (the releases of one Windows
 * version share few platformVersions, and old ones are rare). Elsewhere, the session's own value if it
 * is real (macOS: a random real release of that major version), else the collected one.
 */
export function choosePlatformVersion(
  userAgentOption: IUserAgentOption,
  userAgentHints: IDataUserAgentHints | undefined,
): string {
  const collected = userAgentHints?.jsHighEntropyHints?.platformVersion;
  const own = userAgentOption.uaClientHintsPlatformVersion;
  const isCollectedReal = isRealPlatformVersion(userAgentOption, collected);

  if (userAgentOption.operatingSystemCleanName === 'windows' && isCollectedReal) return collected;
  if (isRealPlatformVersion(userAgentOption, own)) return own;
  if (isCollectedReal) return collected;

  // every macOS major version had an x.0.0 release
  const major = userAgentOption.operatingSystemVersion?.major;
  if (userAgentOption.operatingSystemCleanName === 'mac-os' && /^\d+$/.test(major ?? '')) {
    return `${major}.0.0`;
  }
  return own;
}

import { execFileSync } from 'child_process';
import * as Os from 'os';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import IUserAgentOption from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import IUserAgentData from '../../interfaces/IUserAgentData';
import { isPlaceholderBrand } from './buildUserAgentData';

/**
 * Native mode (#45): the session claims to be the machine Hero runs on, with the Chrome that runs. No injected
 * scripts, no device overrides. Set per session with `emulation: 'native'`, or for a whole process with
 * ULX_EMULATION=native.
 */
export function isNativeEmulation(profile: Pick<IEmulationProfile, 'options'>): boolean {
  const emulation = profile?.options?.emulation ?? process.env.ULX_EMULATION;
  return emulation === 'native';
}

export interface IHostOperatingSystem {
  /** navigator.userAgentData.platform */
  platform: 'Windows' | 'macOS' | 'Linux';
  /** the emulator data's operating system name (data with the same network behaviour on Linux: Windows) */
  cleanName: 'windows' | 'mac-os' | 'linux';
  version: { major: string; minor: string; patch?: string };
  /** Sec-CH-UA-Platform-Version as Chrome reports it on this machine */
  platformVersion: string;
}

let hostOperatingSystem: IHostOperatingSystem;

export function getHostOperatingSystem(platform: string = process.platform): IHostOperatingSystem {
  if (platform === process.platform && hostOperatingSystem) return hostOperatingSystem;
  let result: IHostOperatingSystem;
  if (platform === 'win32') {
    // Chrome reports Windows.Foundation.UniversalApiContract's version (Windows 11: 13 and above), from the registry
    // (GetUniversalApiContractVersion in components/embedder_support/user_agent_utils.cc)
    const contract = readWindowsUniversalApiContract();
    const build = Number(Os.release().split('.')[2] ?? 0);
    result = {
      platform: 'Windows',
      cleanName: 'windows',
      version: { major: build >= 22000 ? '11' : '10', minor: '0' },
      platformVersion: contract ?? (build >= 22000 ? '19.0.0' : '10.0.0'),
    };
  } else if (platform === 'darwin') {
    const productVersion = readMacProductVersion() || '15.0.0';
    const [major = '15', minor = '0', patch = '0'] = productVersion.split('.');
    result = {
      platform: 'macOS',
      cleanName: 'mac-os',
      version: { major, minor, patch },
      platformVersion: `${major}.${minor}.${patch}`,
    };
  } else {
    // Chrome on Linux reports no platform version
    result = {
      platform: 'Linux',
      cleanName: 'linux',
      version: { major: '0', minor: '0' },
      platformVersion: '',
    };
  }
  if (platform === process.platform) hostOperatingSystem = result;
  return result;
}

/**
 * Sec-CH-UA-Platform-Version as the given Chrome reports it on this machine. Chrome on Linux reported the kernel
 * version (major.minor.patch of uname's release) until Chrome 137, which made it empty (crrev 1452234).
 */
export function hostPlatformVersion(
  chromeMajor: number,
  platform: string = process.platform,
): string {
  const os = getHostOperatingSystem(platform);
  if (os.platform !== 'Linux' || chromeMajor >= 137) return os.platformVersion;
  const [major = 0, minor = 0, patch = 0] = Os.release()
    .split(/[.-]/)
    .map(x => Number.parseInt(x, 10));
  return [major, minor, patch].map(x => (Number.isFinite(x) ? x : 0)).join('.');
}

/**
 * The user agent Chrome sends on this machine (the reduced form every Chrome sends since Chrome 110: frozen
 * operating system version and minor version numbers), without headless mode's "HeadlessChrome" token.
 */
export function hostUserAgentString(
  chromeMajor: string,
  platform: string = process.platform,
): string {
  let system = 'X11; Linux x86_64';
  if (platform === 'win32') system = 'Windows NT 10.0; Win64; x64';
  if (platform === 'darwin') system = 'Macintosh; Intel Mac OS X 10_15_7';
  return `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeMajor}.0.0.0 Safari/537.36`;
}

/** A user agent option for this machine and the given Chrome (what the session reports about itself). */
export function hostUserAgentOption(browserEngine: IBrowserEngine): IUserAgentOption {
  const [major, minor = '0', build = '0', patch = '0'] = browserEngine.fullVersion.split('.');
  const os = getHostOperatingSystem();
  return {
    browserName: 'chrome',
    browserVersion: { major, minor, build, patch },
    operatingSystemCleanName: os.cleanName,
    operatingSystemVersion: { ...os.version },
    uaClientHintsPlatformVersion: hostPlatformVersion(Number(major)),
    string: hostUserAgentString(major),
  };
}

/**
 * The client hints Chrome reports on this machine, for the user agent override that headless mode needs: an
 * override without them empties navigator.userAgentData. The brands of a Chrome version are the same on every
 * operating system, so they come from the emulator data.
 */
export function hostUserAgentData(
  browserEngine: IBrowserEngine,
  brands: IUserAgentData['brands'],
): IUserAgentData {
  const fullVersion = browserEngine.fullVersion;
  const isArm = process.arch === 'arm64' || process.arch === 'arm';
  const os = getHostOperatingSystem();
  return {
    brands,
    fullVersionList: brands.map(x => ({
      brand: x.brand,
      version: isPlaceholderBrand(x.brand) ? `${x.version}.0.0.0` : fullVersion,
    })),
    uaFullVersion: fullVersion,
    platform: os.platform,
    platformVersion: hostPlatformVersion(Number(fullVersion.split('.')[0])),
    architecture: isArm ? 'arm' : 'x86',
    bitness: process.arch === 'ia32' || process.arch === 'arm' ? '32' : '64',
    model: '',
    mobile: false,
    wow64: false,
    formFactors: ['Desktop'],
  };
}

function readMacProductVersion(): string {
  try {
    return execFileSync('sw_vers', ['-productVersion'], { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

function readWindowsUniversalApiContract(): string | null {
  try {
    const output = execFileSync(
      'reg',
      [
        'query',
        'HKLM\\SOFTWARE\\Microsoft\\WindowsRuntime\\WellKnownContracts',
        '/v',
        'Windows.Foundation.UniversalApiContract',
      ],
      { encoding: 'utf8' },
    );
    const match = output.match(/REG_DWORD\s+0x([0-9a-f]+)/i);
    if (!match) return null;
    // major version in the high 16 bits, minor in the low ones
    const value = Number.parseInt(match[1], 16);
    return `${value >>> 16}.${value & 0xffff}.0`;
  } catch {
    return null;
  }
}

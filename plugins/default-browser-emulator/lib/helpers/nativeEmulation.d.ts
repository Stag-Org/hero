import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import IUserAgentOption from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import IUserAgentData from '../../interfaces/IUserAgentData';
/**
 * Native mode (#45): the session claims to be the machine Hero runs on, with the Chrome that runs. No injected
 * scripts, no device overrides. Set per session with `emulation: 'native'`, or for a whole process with
 * ULX_EMULATION=native.
 */
export declare function isNativeEmulation(profile: Pick<IEmulationProfile, 'options'>): boolean;
export interface IHostOperatingSystem {
    /** navigator.userAgentData.platform */
    platform: 'Windows' | 'macOS' | 'Linux';
    /** the emulator data's operating system name (data with the same network behaviour on Linux: Windows) */
    cleanName: 'windows' | 'mac-os' | 'linux';
    version: {
        major: string;
        minor: string;
        patch?: string;
    };
    /** Sec-CH-UA-Platform-Version as Chrome reports it on this machine */
    platformVersion: string;
}
export declare function getHostOperatingSystem(platform?: string): IHostOperatingSystem;
/**
 * Sec-CH-UA-Platform-Version as the given Chrome reports it on this machine. Chrome on Linux reported the kernel
 * version (major.minor.patch of uname's release) until Chrome 137, which made it empty (crrev 1452234).
 */
export declare function hostPlatformVersion(chromeMajor: number, platform?: string): string;
/**
 * The user agent Chrome sends on this machine (the reduced form every Chrome sends since Chrome 110: frozen
 * operating system version and minor version numbers), without headless mode's "HeadlessChrome" token.
 */
export declare function hostUserAgentString(chromeMajor: string, platform?: string): string;
/** A user agent option for this machine and the given Chrome (what the session reports about itself). */
export declare function hostUserAgentOption(browserEngine: IBrowserEngine): IUserAgentOption;
/**
 * The client hints Chrome reports on this machine, for the user agent override that headless mode needs: an
 * override without them empties navigator.userAgentData. The brands of a Chrome version are the same on every
 * operating system, so they come from the emulator data.
 */
export declare function hostUserAgentData(browserEngine: IBrowserEngine, brands: IUserAgentData['brands']): IUserAgentData;

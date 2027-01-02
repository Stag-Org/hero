import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import IBrowserData from '../../interfaces/IBrowserData';
/**
 * True when a page would see the host's fonts under another system's name: font sets work on Linux hosts only
 * (fontconfig), so a macOS or Windows host shows its own fonts whatever system the session claims.
 */
export declare function showsHostFontsForOtherSystem(hostPlatform: NodeJS.Platform, osName: string): boolean;
/**
 * On a Linux host, starts Chrome with the claimed system's fonts (#265): free look-alikes under that system's font
 * names, and none of the host's own. Without the look-alike fonts installed, Chrome keeps the host's fonts. A macOS or
 * Windows host can't hide its fonts from Chrome, so a session claiming another system logs a warning (#345).
 */
export default function configureFontSet(engine: IBrowserEngine, emulationProfile: IEmulationProfile, data: IBrowserData): void;

import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import IBrowserData from '../../interfaces/IBrowserData';
/**
 * On a Linux host, starts Chrome with the claimed system's fonts (#265): free look-alikes under that system's font
 * names, and none of the host's own. Without the look-alike fonts installed, Chrome keeps the host's fonts.
 */
export default function configureFontSet(engine: IBrowserEngine, emulationProfile: IEmulationProfile, data: IBrowserData): void;

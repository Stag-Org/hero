import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import { parseEnvBool } from '@stag-org/commons/lib/envUtils';
import FontSets from '../fonts/FontSets';
import IBrowserData from '../../interfaces/IBrowserData';

/**
 * On a Linux host, starts Chrome with the claimed system's fonts (#265): free look-alikes under that system's font
 * names, and none of the host's own. Without the look-alike fonts installed, Chrome keeps the host's fonts.
 */
export default function configureFontSet(
  engine: IBrowserEngine,
  emulationProfile: IEmulationProfile,
  data: IBrowserData,
): void {
  // ULX_DISABLE_FONT_SETS=true keeps the host's fonts
  if (process.platform !== 'linux' || parseEnvBool(process.env.ULX_DISABLE_FONT_SETS)) return;
  let claimedFonts: string[];
  try {
    claimedFonts = data.fonts?.fonts ?? [];
  } catch {
    // no browser-fonts.json for this system
    return;
  }
  const osName = emulationProfile.userAgentOption?.operatingSystemCleanName;
  if (!claimedFonts.length || !osName) return;

  const fontconfigFile = FontSets.getFontconfigFile(osName, claimedFonts);
  if (!fontconfigFile) return;
  engine.env = { ...engine.env, FONTCONFIG_FILE: fontconfigFile };
}

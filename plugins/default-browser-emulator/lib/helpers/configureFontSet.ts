import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import { parseEnvBool } from '@stag-org/commons/lib/envUtils';
import Log from '@stag-org/commons/lib/Logger';
import FontSets from '../fonts/FontSets';
import IBrowserData from '../../interfaces/IBrowserData';

const { log } = Log(module);
const warnedHostFonts = new Set<string>();

/**
 * True when a page would see the host's fonts under another system's name: font sets work on Linux hosts only
 * (fontconfig), so a macOS or Windows host shows its own fonts whatever system the session claims.
 */
export function showsHostFontsForOtherSystem(
  hostPlatform: NodeJS.Platform,
  osName: string,
): boolean {
  if (hostPlatform === 'linux') return false;
  const claimed = osName.toLowerCase();
  if (hostPlatform === 'darwin') return !claimed.startsWith('mac');
  if (hostPlatform === 'win32') return !claimed.startsWith('windows');
  return true;
}

/**
 * On a Linux host, starts Chrome with the claimed system's fonts (#265): free look-alikes under that system's font
 * names, and none of the host's own. Without the look-alike fonts installed, Chrome keeps the host's fonts. A macOS or
 * Windows host can't hide its fonts from Chrome, so a session claiming another system logs a warning (#345).
 */
export default function configureFontSet(
  engine: IBrowserEngine,
  emulationProfile: IEmulationProfile,
  data: IBrowserData,
): void {
  // ULX_DISABLE_FONT_SETS=true keeps the host's fonts
  if (parseEnvBool(process.env.ULX_DISABLE_FONT_SETS)) return;
  if (process.platform !== 'linux') {
    warnIfHostFontsShow(emulationProfile.userAgentOption?.operatingSystemCleanName);
    return;
  }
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

/** Once per claimed system: a page sees this macOS or Windows host's fonts, not the claimed system's (#345). */
function warnIfHostFontsShow(osName: string | undefined): void {
  if (!osName || !showsHostFontsForOtherSystem(process.platform, osName)) return;
  if (warnedHostFonts.has(osName)) return;
  warnedHostFonts.add(osName);
  log.warn('FontSets.hostFontsShow', {
    sessionId: null,
    host: process.platform,
    claimed: osName,
    note: `A page sees this host's fonts, not ${osName}'s: the claimed system's fonts need a Linux host (or Hero's Docker image)`,
  });
}

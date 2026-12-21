"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = configureFontSet;
const envUtils_1 = require("@stag-org/commons/lib/envUtils");
const FontSets_1 = require("../fonts/FontSets");
/**
 * On a Linux host, starts Chrome with the claimed system's fonts (#265): free look-alikes under that system's font
 * names, and none of the host's own. Without the look-alike fonts installed, Chrome keeps the host's fonts.
 */
function configureFontSet(engine, emulationProfile, data) {
    // ULX_DISABLE_FONT_SETS=true keeps the host's fonts
    if (process.platform !== 'linux' || (0, envUtils_1.parseEnvBool)(process.env.ULX_DISABLE_FONT_SETS))
        return;
    let claimedFonts;
    try {
        claimedFonts = data.fonts?.fonts ?? [];
    }
    catch {
        // no browser-fonts.json for this system
        return;
    }
    const osName = emulationProfile.userAgentOption?.operatingSystemCleanName;
    if (!claimedFonts.length || !osName)
        return;
    const fontconfigFile = FontSets_1.default.getFontconfigFile(osName, claimedFonts);
    if (!fontconfigFile)
        return;
    engine.env = { ...engine.env, FONTCONFIG_FILE: fontconfigFile };
}
//# sourceMappingURL=configureFontSet.js.map
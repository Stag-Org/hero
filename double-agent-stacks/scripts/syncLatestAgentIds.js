"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("@stag-org/commons/lib/SourceMapSupport");
const default_browser_emulator_1 = require("@stag-org/default-browser-emulator");
const config_1 = require("@double-agent/config");
const Fs = require("fs");
const Path = require("path");
const paths_1 = require("../paths");
const { name, majorVersion } = default_browser_emulator_1.defaultBrowserEngine;
const currentBrowserId = default_browser_emulator_1.defaultBrowserEngine.id;
/**
 * The newest older Chrome that has reference profiles. Versions are skipped (eg Chrome 144 to 157 have none), so
 * "the default minus one" can name a Chrome nobody profiled.
 */
function previousProfiledBrowserId() {
    const profilesDir = Path.join(config_1.default.profilesDataDir, 'profiles');
    const pattern = new RegExp(`--${name}-(\\d+)-0$`);
    const majors = Fs.existsSync(profilesDir)
        ? Fs.readdirSync(profilesDir)
            .map(x => Number(x.match(pattern)?.[1]))
            .filter(x => x && x < majorVersion)
        : [];
    const previous = majors.length ? Math.max(...majors) : majorVersion - 1;
    return `${name}-${previous}-0`;
}
const agents = {
    browserIds: [currentBrowserId, previousProfiledBrowserId()],
};
Fs.writeFileSync((0, paths_1.getExternalDataPath)('userAgentConfig.json'), JSON.stringify(agents, null, 2));
//# sourceMappingURL=syncLatestAgentIds.js.map
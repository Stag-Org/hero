"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.userAgentIdFromProfileDir = userAgentIdFromProfileDir;
exports.extractProfilePathsMap = extractProfilePathsMap;
exports.importProfile = importProfile;
const Fs = require("fs");
const Path = require("path");
const zlib_1 = require("zlib");
/**
 * A profile folder is named after its user agent id, plus "@<machine>" when several machines profiled the same user
 * agent (eg mac-os-15--chrome-158-0@studio).
 */
function userAgentIdFromProfileDir(profileDirName) {
    return profileDirName.split('@')[0];
}
function extractProfilePathsMap(profileDir, userAgentId, profilePathsMap = {}) {
    const fileNames = Fs.readdirSync(profileDir);
    for (const fileName of fileNames) {
        if (fileName.startsWith('_'))
            continue;
        // browser-profile-data stores large profiles (the DOM environment) gzipped
        const isGzipped = fileName.endsWith('.json.gz');
        if (!fileName.endsWith('.json') && !isGzipped)
            continue;
        // a run that already unzipped a profile keeps both files: read the plain one
        if (isGzipped && fileNames.includes(fileName.replace(/\.gz$/, '')))
            continue;
        const [pluginId, filenameSuffix] = fileName.replace(/\.json(\.gz)?$/, '').split('--');
        const profilePath = Path.join(profileDir, fileName);
        profilePathsMap[pluginId] = profilePathsMap[pluginId] || {};
        if (filenameSuffix) {
            profilePathsMap[pluginId][userAgentId] ??= {};
            profilePathsMap[pluginId][userAgentId][filenameSuffix] = profilePath;
        }
        else {
            profilePathsMap[pluginId][userAgentId] = profilePath;
        }
    }
    return profilePathsMap;
}
function importProfile(profilePath) {
    if (typeof profilePath === 'string') {
        const rawData = readProfileFile(profilePath);
        try {
            return JSON.parse(rawData);
        }
        catch (error) {
            console.log(profilePath);
            throw error;
        }
    }
    else {
        const dataByFilenameSuffix = {};
        let profile;
        for (const filenameSuffix of Object.keys(profilePath)) {
            const rawData = readProfileFile(profilePath[filenameSuffix]);
            try {
                profile = JSON.parse(rawData);
            }
            catch (error) {
                console.log(profilePath[filenameSuffix]);
                throw error;
            }
            dataByFilenameSuffix[filenameSuffix] = profile.data;
        }
        profile.data = dataByFilenameSuffix;
        return profile;
    }
}
function readProfileFile(path) {
    if (path.endsWith('.gz'))
        return (0, zlib_1.gunzipSync)(Fs.readFileSync(path)).toString('utf8');
    return Fs.readFileSync(path, 'utf8');
}
//# sourceMappingURL=ProfileUtils.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = getStableChromeVersions;
const axios_1 = require("axios");
/**
 * versions.json of Stag-Org/chrome-versions (CHROME_VERSIONS_REPO to override). The repository is
 * private, so it is read through the GitHub API when CHROME_VERSIONS_TOKEN, GITHUB_TOKEN or GH_TOKEN
 * is set.
 */
function getChromeVersionsJsonRequest() {
    const repo = process.env.CHROME_VERSIONS_REPO || 'Stag-Org/chrome-versions';
    const token = process.env.CHROME_VERSIONS_TOKEN || process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
    if (!token)
        return { url: `https://raw.githubusercontent.com/${repo}/main/versions.json` };
    return {
        url: `https://api.github.com/repos/${repo}/contents/versions.json?ref=main`,
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.raw+json' },
    };
}
async function getStableChromeVersions(take) {
    const { url, headers } = getChromeVersionsJsonRequest();
    const response = await axios_1.default.get(url, {
        headers,
        responseType: 'json',
    });
    const versionsByMajorPresorted = {};
    for (const [version, support] of Object.entries(response.data)) {
        const parts = version.split('.').filter(Boolean).map(Number);
        const major = parts[0];
        versionsByMajorPresorted[major] ??= { id: `chrome-${major}-0`, major, versions: [] };
        versionsByMajorPresorted[major].versions.push({
            fullVersion: version,
            patch: parts[3],
            linux: !!support.linux,
            mac: !!support.mac,
            win: !!support.win32,
        });
        versionsByMajorPresorted[major].versions.sort((a, b) => b.patch - a.patch);
    }
    return Object.entries(versionsByMajorPresorted)
        .sort((a, b) => {
        return Number(b[0]) - Number(a[0]);
    })
        .map(x => x[1])
        .slice(0, take);
}
//# sourceMappingURL=getStableChromeVersions.js.map
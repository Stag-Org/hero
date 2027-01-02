"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const OsUtils_1 = require("../lib/OsUtils");
class OsMarketshareGenerator {
    constructor(statcounter) {
        this.byId = {};
        const { macVersions, osVersions, winVersions } = statcounter;
        for (const report of [macVersions, winVersions]) {
            if (report.fromMonthYear !== osVersions.fromMonthYear ||
                report.toMonthYear !== osVersions.toMonthYear)
                throw new Error('Market share reports cover different months');
        }
        const winPct = osVersions.results.Windows.map(Number);
        const macPct = winPct.map((_, i) => Number(osVersions.results['OS X']?.[i] ?? 0) + Number(osVersions.results.macOS?.[i] ?? 0));
        for (const [rawOsString, rawValues] of Object.entries(macVersions.results)) {
            const id = extractOsId(rawOsString);
            this.byId[id] = (this.byId[id] ?? 0) + extractMarketshare(rawValues, macPct);
        }
        for (const [rawOsString, rawValues] of Object.entries(winVersions.results)) {
            const id = extractOsId(rawOsString);
            this.byId[id] = (this.byId[id] ?? 0) + extractMarketshare(rawValues, winPct);
        }
    }
    get(key) {
        return this.byId[key];
    }
    toJSON() {
        return { ...this.byId };
    }
}
exports.default = OsMarketshareGenerator;
// HELPER FUNCTIONS
function averagePercent(counts) {
    const avg = Math.round((10 * counts.reduce((tot, vl) => tot + vl, 0)) / counts.length);
    return avg / 10;
}
function extractOsId(rawOsString) {
    const osString = cleanOsString(rawOsString);
    const name = (0, OsUtils_1.createOsName)(osString);
    const version = extractVersion(osString, name);
    return (0, OsUtils_1.createOsId)({ name, version });
}
function extractMarketshare(rawValues, osPct) {
    if (rawValues.length !== osPct.length || !osPct.length)
        throw new Error('Incomplete monthly data');
    const percents = rawValues.map((x, i) => (Number(x) * osPct[i]) / 100);
    return averagePercent(percents);
}
function cleanOsString(osString) {
    return osString
        .replace('macOS', 'OS X')
        .replace('mac OS X', 'OS X')
        .replace('OS X 10.15', 'OS X Catalina');
}
function extractVersion(osString, osName) {
    const versionString = osString.replace('Win', '').replace('OS X', '').trim();
    if (versionString === 'Other') {
        return {
            name: versionString,
            major: '0',
            minor: '0',
        };
    }
    // Statcounter can combine a marketing name and a numeric release, e.g. Big Sur 10.16.
    const release = versionString.match(/(?:^|\s)(\d+\.\d+)$/)?.[1] ?? versionString;
    const [majorVersion, minorVersion] = release.split('.');
    return (0, OsUtils_1.createOsVersion)(osName, majorVersion, minorVersion ?? '0');
}
//# sourceMappingURL=OsMarketshareGenerator.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const compareVersions = require('compare-versions');
class UserAgentSelector {
    constructor(userAgentSelector) {
        this.userAgentSelector = userAgentSelector;
        this.selectors = this.extractUserAgentSelectors();
        this.isMatch = this.isMatch.bind(this);
    }
    isMatch(userAgent) {
        if (!this.selectors.length)
            return true;
        for (const { name, matches } of this.selectors) {
            // must match every selector
            if (name === userAgent.browserName) {
                if (!this.browserVersions(userAgent).some(x => matches.every(y => isMatch(x, y)))) {
                    return false;
                }
            }
            else if (name === userAgent.operatingSystemName) {
                const version = this.operatingSystemVersion(userAgent.operatingSystemVersion);
                // Mac OS entries stand for all of their point releases, so a part they leave out matches any
                const isRollup = name === 'Mac OS';
                if (!matches.every(x => isMatch(version, x, isRollup)))
                    return false;
            }
            else {
                return false;
            }
        }
        return true;
    }
    /** The stable patches of a matching user agent that the selector accepts: it can name a full browser version. */
    matchingPatches(userAgent) {
        const matches = this.selectors.find(x => x.name === userAgent.browserName)?.matches ?? [];
        const [major, minor, build] = userAgent.browserBaseVersion;
        return userAgent.stablePatchVersions.filter(patch => matches.every(x => isMatch([major, minor, build ?? 0, patch], x)));
    }
    browserVersions(userAgent) {
        const baseVersion = userAgent.browserBaseVersion.map(x => x ?? 0);
        if (!userAgent.stablePatchVersions.length)
            return [baseVersion];
        return userAgent.stablePatchVersions.map(patch => [...baseVersion.slice(0, 3), patch]);
    }
    extractUserAgentSelectors() {
        const selectorByName = {};
        const parts = this.userAgentSelector
            .substr(1)
            .toLowerCase()
            .split('&')
            .map(x => x.trim())
            .filter(Boolean);
        for (const part of parts) {
            // dropping a clause that can't be read would select more than the caller asked for
            const clause = part.match(/^([a-z][a-z\s-]*?)(?:(?:\s*([<>]\s*=|[<>=])\s*|\s+|(?=\d))((?:\d+|[x*])(?:\.(?:\d+|[x*]))*))?$/);
            if (!clause) {
                throw new Error(`Can't read "${part}" in the user agent selector (${this.userAgentSelector}). Use a name, or a name, an operator (=, <, <=, > or >=) and a version.`);
            }
            const [, rawName, rawOperator = '=', rawVersion = '*'] = clause;
            const name = this.cleanupName(rawName);
            const operator = rawOperator.replace(/\s/g, '');
            // only the parts before a wildcard are compared
            const versionParts = rawVersion
                .split(/\.?[x*]/)[0]
                .split('.')
                .filter(Boolean)
                .map(Number);
            selectorByName[name] = selectorByName[name] || { name, matches: [] };
            selectorByName[name].matches.push({ operator, version: versionParts });
        }
        return Object.values(selectorByName);
    }
    operatingSystemVersion(version) {
        return [version.major, version.minor, version.patch]
            .filter(x => x !== undefined && x !== null)
            .map(Number);
    }
    cleanupName(name) {
        name = name.trim();
        if (name.startsWith('chrome'))
            return 'Chrome';
        if (name.startsWith('firefox'))
            return 'Firefox';
        if (name.startsWith('safari'))
            return 'Safari';
        if (name.startsWith('mac'))
            return 'Mac OS';
        if (name.startsWith('win'))
            return 'Windows';
        if (name.startsWith('linux'))
            return 'Linux';
        return name.split(' ')[0];
    }
}
exports.default = UserAgentSelector;
/**
 * Compares as many parts as the selector names, so "<= 106" includes every build of 106 and "> 106" starts at 107.
 */
function isMatch(version, match, isRollup = false) {
    let length = match.version.length;
    if (isRollup)
        length = Math.min(length, version.length);
    if (!length)
        return true;
    const toString = (parts) => Array.from({ length }, (_, i) => parts[i] ?? 0).join('.');
    return compareVersions.compare(toString(version), toString(match.version), match.operator);
}
//# sourceMappingURL=UserAgentSelector.js.map
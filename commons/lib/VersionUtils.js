"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isSemverSatisfied = isSemverSatisfied;
exports.nextVersion = nextVersion;
// semver ships no types and @types/semver isn't installed: the functions used, typed here
const semver = require('semver');
function isSemverSatisfied(version, isSatisfiedByVersion) {
    return semver.satisfies(isSatisfiedByVersion, `~${version}`, { includePrerelease: true });
}
function nextVersion(version) {
    return semver.inc(version, 'patch');
}
//# sourceMappingURL=VersionUtils.js.map
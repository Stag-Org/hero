"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createChecks = createChecks;
const scorers_1 = require("@double-agent/analyze/lib/scorers");
const matchers_1 = require("@double-agent/analyze/lib/matchers");
const Plugin_1 = require("@double-agent/analyze/lib/Plugin");
const ExpectedValuesCheck_1 = require("@double-agent/analyze/lib/checks/ExpectedValuesCheck");
/**
 * The time zone must be the IP's (or share its UTC offset), and the first language one of the IP country's, or
 * English. The reference browsers' own results don't matter: the expected values are the same for every user agent.
 */
class IpLocation extends Plugin_1.default {
    initialize(profiles) {
        const checks = [];
        for (const [profileIndex, profile] of profiles.entries()) {
            checks.push(...this.fromProfile(profileIndex, createChecks(profile)));
        }
        this.initializeProbes({
            layerKey: 'IPL',
            layerName: 'IP Location',
            checks,
            matcher: matchers_1.PositiveMatcher,
            scorer: scorers_1.DiffGradient,
        });
    }
    runIndividual(profile) {
        return this.runProbes('IPL', profile.userAgentId, createChecks(profile));
    }
}
exports.default = IpLocation;
function createChecks(profile) {
    const { userAgentId } = profile;
    const data = profile.data?.https;
    if (!data)
        return [];
    return [
        new ExpectedValuesCheck_1.default({ userAgentId }, { path: 'ip.timeZone' }, ['matches-ip', 'unknown'], data.timeZone),
        new ExpectedValuesCheck_1.default({ userAgentId }, { path: 'ip.language' }, ['matches-ip-country', 'english', 'unknown'], data.language),
    ];
}
//# sourceMappingURL=index.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createChecks = createChecks;
const scorers_1 = require("@double-agent/analyze/lib/scorers");
const matchers_1 = require("@double-agent/analyze/lib/matchers");
const Plugin_1 = require("@double-agent/analyze/lib/Plugin");
const StringCheck_1 = require("@double-agent/analyze/lib/checks/StringCheck");
const ExpectedValuesCheck_1 = require("@double-agent/analyze/lib/checks/ExpectedValuesCheck");
/**
 * A browser's WebRTC traffic leaves from its own host even when its requests go through a proxy. The public address
 * STUN reports must be the connection's, and the address DoubleAgent's STUN server saw must be the one the page read
 * (a page script can rewrite the candidates, not the packets). Chrome shows local addresses only as .local names.
 */
class BrowserWebRtc extends Plugin_1.default {
    initialize(profiles) {
        const checks = [];
        for (const [profileIndex, profile] of profiles.entries()) {
            checks.push(...this.fromProfile(profileIndex, createChecks(profile)));
        }
        this.initializeProbes({
            layerKey: 'RTC',
            layerName: 'WebRTC Addresses',
            checks,
            matcher: matchers_1.PositiveMatcher,
            scorer: scorers_1.DiffGradient,
        });
    }
    runIndividual(profile) {
        return this.runProbes('RTC', profile.userAgentId, createChecks(profile));
    }
}
exports.default = BrowserWebRtc;
function createChecks(profile) {
    const { userAgentId } = profile;
    const data = profile.data?.https;
    if (!data)
        return [];
    return [
        new StringCheck_1.default({ userAgentId }, { path: 'webrtc.hostCandidates' }, data.hostCandidates.join(',') || 'none'),
        // no public address at all (UDP blocked) proves nothing either way
        new ExpectedValuesCheck_1.default({ userAgentId }, { path: 'webrtc.publicAddress' }, ['matches-connection', 'none'], data.publicAddress),
        new ExpectedValuesCheck_1.default({ userAgentId }, { path: 'webrtc.stunServerAddress' }, ['matches-candidate', 'not-seen'], data.stunServerAddress),
    ];
}
//# sourceMappingURL=index.js.map
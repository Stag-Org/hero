"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createChecks = createChecks;
const scorers_1 = require("@double-agent/analyze/lib/scorers");
const matchers_1 = require("@double-agent/analyze/lib/matchers");
const Plugin_1 = require("@double-agent/analyze/lib/Plugin");
const BooleanCheck_1 = require("@double-agent/analyze/lib/checks/BooleanCheck");
const StringCheck_1 = require("@double-agent/analyze/lib/checks/StringCheck");
/**
 * Whether the browser tried HTTP/3 after the page advertised it, and with which QUIC version, compared with the
 * reference browser. Real Chrome tries on a direct connection; behind a proxy it never does (docs/decisions/http3.md),
 * so this flags a proxied browser too: read it as "this connection is not a direct one".
 */
class Http3Upgrade extends Plugin_1.default {
    initialize(profiles) {
        const checks = [];
        for (const [profileIndex, profile] of profiles.entries()) {
            checks.push(...this.fromProfile(profileIndex, createChecks(profile)));
        }
        this.initializeProbes({
            layerKey: 'H3U',
            layerName: 'HTTP/3 Upgrade',
            checks,
            matcher: matchers_1.PositiveMatcher,
            scorer: scorers_1.DiffGradient,
        });
    }
    runIndividual(profile) {
        return this.runProbes('H3U', profile.userAgentId, createChecks(profile));
    }
}
exports.default = Http3Upgrade;
function createChecks(profile) {
    const { userAgentId } = profile;
    const data = profile.data?.https;
    if (!data)
        return [];
    const checks = [
        new BooleanCheck_1.default({ userAgentId }, { path: 'h3.attempted' }, data.attempted),
    ];
    if (data.attempted) {
        checks.push(new StringCheck_1.default({ userAgentId }, { path: 'h3.quicVersion' }, data.quicVersion));
    }
    return checks;
}
//# sourceMappingURL=index.js.map
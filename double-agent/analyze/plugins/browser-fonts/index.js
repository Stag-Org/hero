"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createChecks = createChecks;
const scorers_1 = require("@double-agent/analyze/lib/scorers");
const matchers_1 = require("@double-agent/analyze/lib/matchers");
const Plugin_1 = require("@double-agent/analyze/lib/Plugin");
const BooleanCheck_1 = require("@double-agent/analyze/lib/checks/BooleanCheck");
/**
 * The fonts a page finds by measuring text must be the claimed operating system's: a font the reference doesn't
 * have (eg a Linux font under a macOS user agent) or one it has that's missing are both flagged.
 */
class BrowserFonts extends Plugin_1.default {
    initialize(profiles) {
        const checks = [];
        for (const [profileIndex, profile] of profiles.entries()) {
            checks.push(...this.fromProfile(profileIndex, createChecks(profile)));
        }
        this.initializeProbes({
            layerKey: 'FNT',
            layerName: 'Fonts',
            checks,
            matcher: matchers_1.PositiveMatcher,
            scorer: scorers_1.DiffGradient,
        });
    }
    runIndividual(profile) {
        return this.runProbes('FNT', profile.userAgentId, createChecks(profile), undefined, {
            extraCheckKey: check => check.meta.path,
        });
    }
}
exports.default = BrowserFonts;
function createChecks(profile) {
    const { userAgentId } = profile;
    return [...new Set(profile.data?.fonts ?? [])].map(font => new BooleanCheck_1.default({ userAgentId }, { path: `font:${font}` }, true));
}
//# sourceMappingURL=index.js.map
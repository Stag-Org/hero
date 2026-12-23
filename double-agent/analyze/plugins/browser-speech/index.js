"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createChecks = createChecks;
const scorers_1 = require("@double-agent/analyze/lib/scorers");
const matchers_1 = require("@double-agent/analyze/lib/matchers");
const Plugin_1 = require("@double-agent/analyze/lib/Plugin");
const BooleanCheck_1 = require("@double-agent/analyze/lib/checks/BooleanCheck");
const StringCheck_1 = require("@double-agent/analyze/lib/checks/StringCheck");
/**
 * speechSynthesis.getVoices() lists the operating system's voices: macOS has well over a hundred, Windows a few
 * "Microsoft ..." ones, and Chrome on a Linux server none. Each voice must be one the reference has, with the same
 * language and flags, and the reference's voices must be there.
 */
class BrowserSpeech extends Plugin_1.default {
    initialize(profiles) {
        const checks = [];
        for (const [profileIndex, profile] of profiles.entries()) {
            checks.push(...this.fromProfile(profileIndex, createChecks(profile)));
        }
        this.initializeProbes({
            layerKey: 'SPC',
            layerName: 'Speech Voices',
            checks,
            matcher: matchers_1.PositiveMatcher,
            scorer: scorers_1.DiffGradient,
        });
    }
    runIndividual(profile) {
        return this.runProbes('SPC', profile.userAgentId, createChecks(profile), undefined, {
            extraCheckKey: check => (check.meta.path.startsWith('voice:') ? check.meta.path : undefined),
        });
    }
}
exports.default = BrowserSpeech;
function createChecks(profile) {
    const { userAgentId } = profile;
    // the http page's voices aren't saved on every machine, so only https is compared
    const voices = profile.data?.https?.voices ?? [];
    const checks = [
        new BooleanCheck_1.default({ userAgentId }, { path: 'voices.any' }, voices.length > 0),
    ];
    for (const voice of voices) {
        checks.push(new StringCheck_1.default({ userAgentId }, { path: `voice:${voice.name}` }, `lang=${voice.lang};local=${voice.localService};default=${voice.default}`));
    }
    return checks;
}
//# sourceMappingURL=index.js.map
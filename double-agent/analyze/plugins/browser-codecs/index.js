"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const scorers_1 = require("@double-agent/analyze/lib/scorers");
const matchers_1 = require("@double-agent/analyze/lib/matchers");
const Plugin_1 = require("@double-agent/analyze/lib/Plugin");
const CheckGenerator_1 = require("./lib/CheckGenerator");
class BrowserCodecs extends Plugin_1.default {
    initialize(profiledProfiles) {
        const videoChecks = [];
        const audioChecks = [];
        const mediaChecks = [];
        for (const [profileIndex, profile] of profiledProfiles.entries()) {
            const checkGenerator = new CheckGenerator_1.default(profile);
            videoChecks.push(...this.fromProfile(profileIndex, checkGenerator.videoChecks));
            audioChecks.push(...this.fromProfile(profileIndex, checkGenerator.audioChecks));
            mediaChecks.push(...this.fromProfile(profileIndex, checkGenerator.mediaChecks));
        }
        this.initializeProbes({
            layerKey: 'VCD',
            layerName: 'Video Codecs',
            // description: 'Checks that the browser agent supports the ${title} codecs found in a default installation`',
            checks: videoChecks,
            matcher: matchers_1.PositiveMatcher,
            scorer: scorers_1.DiffGradient,
        });
        this.initializeProbes({
            layerKey: 'ACD',
            layerName: 'Audio Codecs',
            // description: 'Compares mime types and clock rates.',
            checks: audioChecks,
            matcher: matchers_1.PositiveMatcher,
            scorer: scorers_1.DiffGradient,
        });
        this.initializeProbes({
            layerKey: 'MED',
            layerName: 'Media Capabilities',
            checks: mediaChecks,
            matcher: matchers_1.PositiveMatcher,
            scorer: scorers_1.DiffGradient,
        });
    }
    runIndividual(profile) {
        const checkGenerator = new CheckGenerator_1.default(profile);
        return [
            ...this.runProbes('VCD', profile.userAgentId, checkGenerator.videoChecks),
            ...this.runProbes('ACD', profile.userAgentId, checkGenerator.audioChecks),
            ...this.runProbes('MED', profile.userAgentId, checkGenerator.mediaChecks),
        ];
    }
}
exports.default = BrowserCodecs;
//# sourceMappingURL=index.js.map
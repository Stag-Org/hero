"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const scorers_1 = require("@double-agent/analyze/lib/scorers");
const matchers_1 = require("@double-agent/analyze/lib/matchers");
const Plugin_1 = require("@double-agent/analyze/lib/Plugin");
const CheckGenerator_1 = require("./lib/CheckGenerator");
class TcpPlugin extends Plugin_1.default {
    initialize(profiles) {
        const ttlChecks = [];
        const winChecks = [];
        const optionChecks = [];
        // what each user agent's references sent is allowed too, not only the operating system's defaults (#220)
        const referencesByUserAgentId = new Map();
        for (const profile of profiles) {
            const list = referencesByUserAgentId.get(profile.userAgentId) ?? [];
            list.push(profile);
            referencesByUserAgentId.set(profile.userAgentId, list);
        }
        const expectedByUserAgentId = new Map();
        for (const [userAgentId, references] of referencesByUserAgentId) {
            expectedByUserAgentId.set(userAgentId, (0, CheckGenerator_1.expectedTcpValues)(userAgentId, references));
        }
        for (const [profileIndex, profile] of profiles.entries()) {
            const checkGenerator = new CheckGenerator_1.default(profile, expectedByUserAgentId.get(profile.userAgentId));
            ttlChecks.push(...this.fromProfile(profileIndex, checkGenerator.ttlChecks));
            winChecks.push(...this.fromProfile(profileIndex, checkGenerator.winChecks));
            optionChecks.push(...this.fromProfile(profileIndex, checkGenerator.optionChecks));
        }
        this.initializeProbes({
            layerKey: 'TTL',
            layerName: 'Time-to-Live',
            // description: 'Checks that the browser agent supports the ${title} codecs found in a default installation`',
            checks: ttlChecks,
            matcher: matchers_1.PositiveMatcher,
            scorer: scorers_1.DiffGradient,
        });
        this.initializeProbes({
            layerKey: 'WNS',
            layerName: 'Window Size',
            // description: 'Checks that the browser agent supports the ${title} codecs found in a default installation`',
            checks: winChecks,
            matcher: matchers_1.PositiveMatcher,
            scorer: scorers_1.DiffGradient,
        });
        this.initializeProbes({
            layerKey: 'TOP',
            layerName: 'TCP Options',
            checks: optionChecks,
            matcher: matchers_1.PositiveMatcher,
            scorer: scorers_1.DiffGradient,
        });
    }
    runIndividual(profile) {
        // scored against the same allowed values the probes were made with
        const checkGenerator = new CheckGenerator_1.default(profile, {
            ttl: this.expectedFromProbes('ttl', profile.userAgentId),
            windowSizes: this.expectedFromProbes('wns', profile.userAgentId),
            options: this.expectedFromProbes('top', profile.userAgentId),
        });
        return [
            ...this.runProbes('TTL', profile.userAgentId, checkGenerator.ttlChecks),
            ...this.runProbes('WNS', profile.userAgentId, checkGenerator.winChecks),
            ...this.runProbes('TOP', profile.userAgentId, checkGenerator.optionChecks),
        ];
    }
    expectedFromProbes(layerKey, userAgentId) {
        const layer = this.layers.find(x => x.key === layerKey);
        if (!layer)
            return [];
        for (const bucket of this.probeBuckets) {
            if (bucket.layerId !== layer.id)
                continue;
            if (bucket.userAgentIds.length && !bucket.userAgentIds.includes(userAgentId))
                continue;
            for (const probe of bucket.probes) {
                const [expectedValues] = probe.args;
                if (Array.isArray(expectedValues))
                    return expectedValues;
            }
        }
        return [];
    }
}
exports.default = TcpPlugin;
//# sourceMappingURL=index.js.map
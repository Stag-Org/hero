"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const scorers_1 = require("@double-agent/analyze/lib/scorers");
const matchers_1 = require("@double-agent/analyze/lib/matchers");
const Plugin_1 = require("@double-agent/analyze/lib/Plugin");
const CheckGenerator_1 = require("./lib/CheckGenerator");
class TlsClienthello extends Plugin_1.default {
    initialize(profiles) {
        const checks = [];
        for (const [profileIndex, profile] of profiles.entries()) {
            const checkGenerator = new CheckGenerator_1.default(profile);
            checks.push(...this.fromProfile(profileIndex, checkGenerator.checks));
        }
        this.initializeProbes({
            layerKey: 'CLH',
            layerName: 'Client Hello',
            // description: 'Checks that the browser agent supports the ${title} codecs found in a default installation`',
            checks,
            matcher: matchers_1.PositiveMatcher,
            scorer: scorers_1.DiffGradient,
        });
    }
    runIndividual(profile) {
        const checkGenerator = new CheckGenerator_1.default(profile);
        return this.runProbes('CLH', profile.userAgentId, checkGenerator.checks, undefined, {
            // an extension no reference sends, by name
            extraCheckKey: check => check.meta.path === 'clientHello.extensions.decimal' ? check.signature : undefined,
        });
    }
}
exports.default = TlsClienthello;
//# sourceMappingURL=index.js.map
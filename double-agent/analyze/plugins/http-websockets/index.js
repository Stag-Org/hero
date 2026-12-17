"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const scorers_1 = require("@double-agent/analyze/lib/scorers");
const matchers_1 = require("@double-agent/analyze/lib/matchers");
const Plugin_1 = require("@double-agent/analyze/lib/Plugin");
const SharedCheckGenerator_1 = require("@double-agent/analyze/lib/headers/SharedCheckGenerator");
const CheckGenerator_1 = require("./lib/CheckGenerator");
class HttpWebsocketHeaders extends Plugin_1.default {
    initialize(profiles) {
        const checks = [];
        for (const [profileIndex, profile] of profiles.entries()) {
            const checkGenerator = new CheckGenerator_1.default(profile);
            checks.push(...this.fromProfile(profileIndex, checkGenerator.checks));
        }
        this.initializeProbes({
            layerKey: 'WSH',
            layerName: 'Websocket Headers',
            // description: 'Compares header order, capitalization and default values to normal (recorded) user agent values',
            checks,
            matcher: matchers_1.PositiveMatcher,
            scorer: scorers_1.DiffGradient,
        });
    }
    runIndividual(profile) {
        const checkGenerator = new CheckGenerator_1.default(profile);
        return this.runProbes('WSH', profile.userAgentId, checkGenerator.checks, undefined, {
            extraCheckKey: SharedCheckGenerator_1.headerExtraCheckKey,
        });
    }
}
exports.default = HttpWebsocketHeaders;
//# sourceMappingURL=index.js.map
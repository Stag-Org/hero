"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Plugin_1 = require("@double-agent/analyze/lib/Plugin");
const matchers_1 = require("@double-agent/analyze/lib/matchers");
const scorers_1 = require("@double-agent/analyze/lib/scorers");
const CheckGenerator_1 = require("./lib/CheckGenerator");
const scopes_1 = require("./lib/scopes");
class BrowserDom extends Plugin_1.default {
    initialize(profiles) {
        const checks = [];
        for (const [profileIndex, profile] of profiles.entries()) {
            const checkGenerator = new CheckGenerator_1.default(profile);
            // each scope has as many checks as the window (100,000 and more): push(...checks) overflows the stack
            for (const check of this.fromProfile(profileIndex, checkGenerator.checks))
                checks.push(check);
            for (const check of this.fromProfile(profileIndex, (0, scopes_1.createScopeChecks)(profile))) {
                checks.push(check);
            }
        }
        this.initializeProbes({
            layerKey: 'DOM',
            layerName: 'Document Object Model',
            checks,
            matcher: matchers_1.PositiveMatcher,
            scorer: scorers_1.DiffGradient,
        });
    }
    runIndividual(profile) {
        const checkGenerator = new CheckGenerator_1.default(profile);
        // a worker or iframe scope is checked only once the references have it (older references don't)
        const referenceScopes = new Set(this.probes.map(probe => (0, scopes_1.scopeOfPath)(probe.check.meta.path)));
        const scopeChecks = (0, scopes_1.createScopeChecks)(profile).filter(check => referenceScopes.has((0, scopes_1.scopeOfPath)(check.meta.path)));
        const checks = [...checkGenerator.checks, ...scopeChecks];
        const flags = this.runProbes('DOM', profile.userAgentId, checks, undefined, {
            // a property no reference has (eg window.cdc_..., added by ChromeDriver)
            extraCheckKey: check => check.meta.path,
        });
        return onlyOutermostExtraPaths(flags);
    }
}
exports.default = BrowserDom;
/**
 * An extra object brings extra paths for everything inside it: keep the flag for the object itself.
 */
function onlyOutermostExtraPaths(flags) {
    const extraPaths = new Set(flags.filter(x => x.checkName === Plugin_1.extraCheckName).map(x => x.checkMeta.path));
    return flags.filter(flag => {
        if (flag.checkName !== Plugin_1.extraCheckName)
            return true;
        const parts = flag.checkMeta.path.split('.');
        for (let i = 1; i < parts.length; i += 1) {
            if (extraPaths.has(parts.slice(0, i).join('.')))
                return false;
        }
        return true;
    });
}
//# sourceMappingURL=index.js.map
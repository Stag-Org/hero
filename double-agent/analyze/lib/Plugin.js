"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.extraCheckName = void 0;
const Path = require("path");
const ProbeBucketGenerator_1 = require("./ProbeBucketGenerator");
const BaseCheck_1 = require("./checks/BaseCheck");
class Plugin {
    constructor(pluginDir) {
        this.probeBuckets = [];
        this.layers = [];
        this.dir = pluginDir;
        this.id = Path.basename(pluginDir);
        // eslint-disable-next-line global-require,import/no-dynamic-require
        const packageJson = require(`${pluginDir}/package.json`);
        if (packageJson) {
            this.summary = packageJson.description;
        }
    }
    get probes() {
        const probesById = {};
        this.probeBuckets.forEach(bucket => bucket.probes.forEach(probe => (probesById[probe.id] = probe)));
        return Object.values(probesById);
    }
    // whether any probe applies to this user agent: without one, its data can't be scored (#217)
    hasProbesFor(userAgentId) {
        return this.probeBuckets.some(x => x.probes.length && (!x.userAgentIds.length || x.userAgentIds.includes(userAgentId)));
    }
    /**
     * Marks which reference profile made each check: several machines can profile one user agent, and a probe only
     * some of them made is optional (see ProbeBucketGenerator).
     */
    fromProfile(profileIndex, checks) {
        for (const check of checks) {
            check.identity = { ...check.identity, profileKey: String(profileIndex) };
        }
        return checks;
    }
    initializeProbes(meta) {
        if (meta.layerKey)
            meta.layerKey = meta.layerKey.toLowerCase();
        const probeBucketGenerator = new ProbeBucketGenerator_1.default(this.id, meta);
        this.layers.push(probeBucketGenerator.layer);
        // a DOM layer has a bucket per check (100,000 and more): push(...buckets) overflows the stack
        for (const probeBucket of probeBucketGenerator.probeBuckets) {
            this.probeBuckets.push(probeBucket);
        }
    }
    runProbes(layerKey, userAgentId, checks, profileCountOverTime, options = {}) {
        layerKey = layerKey.toLowerCase();
        const flags = [];
        const checkType = profileCountOverTime ? BaseCheck_1.CheckType.OverTime : BaseCheck_1.CheckType.Individual;
        const checksBySignature = {};
        const checksById = {};
        for (const check of checks) {
            checksById[check.id] = check;
            checksBySignature[check.signature] = check;
        }
        const layer = this.layers.find(x => x.key === layerKey);
        if (!layer)
            throw new Error(`${this.id} plugin missing layer key: ${layerKey}`);
        const probeBuckets = this.probeBuckets.filter(x => {
            return (x.layerId === layer.id && (!x.userAgentIds.length || x.userAgentIds.includes(userAgentId)));
        });
        // A probe that only some of this user agent's reference profiles made (several machines) is optional: missing
        // it is fine as long as the tested browser matches another probe of the same check.
        const matchedCheckIds = new Set();
        const unmatchedOptionalFlags = new Map();
        for (const probeBucket of probeBuckets) {
            const isOptional = probeBucket.optionalUserAgentIds?.includes(userAgentId);
            for (const probe of probeBucket.probes) {
                if (probe.checkType !== checkType)
                    continue;
                const toCheck = checksBySignature[probe.check.signature];
                const humanScore = probe.check.generateHumanScore(toCheck, profileCountOverTime);
                if (humanScore >= 100) {
                    matchedCheckIds.add(probe.check.id);
                    continue;
                }
                const invalidCheckSignature = checksById[probe.check.id]?.signature ?? '[None Provided]';
                const flag = {
                    pluginId: this.id,
                    userAgentId,
                    humanScore,
                    probeId: probe.id,
                    probeBucketId: probeBucket.id,
                    checkId: probe.check.id,
                    checkSignature: probe.check.signature,
                    invalidCheckSignature,
                    checkName: probe.checkName,
                    checkType: probe.checkType,
                    checkMeta: probe.checkMeta,
                    toCheckArgs: toCheck?.args,
                };
                if (isOptional) {
                    if (!unmatchedOptionalFlags.has(probe.check.id)) {
                        unmatchedOptionalFlags.set(probe.check.id, flag);
                    }
                }
                else {
                    flags.push(flag);
                }
            }
        }
        for (const [checkId, flag] of unmatchedOptionalFlags) {
            if (!matchedCheckIds.has(checkId))
                flags.push(flag);
        }
        if (options.extraCheckKey) {
            const { extraCheckKey } = options;
            flags.push(...this.flagExtraChecks(userAgentId, checks, checkType, probeBuckets, extraCheckKey));
        }
        return flags;
    }
    /**
     * The probes only say what the reference browsers sent, so a check of something they never sent (an extra TLS
     * extension, header or window property) matches no probe and would go unnoticed. This flags each such check:
     * one whose key (eg its path) no probe for this user agent has.
     */
    flagExtraChecks(userAgentId, checks, checkType, probeBuckets, extraCheckKey) {
        const expectedKeys = new Set();
        for (const probeBucket of probeBuckets) {
            for (const probe of probeBucket.probes) {
                const key = extraCheckKey(probe.check);
                if (key)
                    expectedKeys.add(key);
            }
        }
        const flags = [];
        const flaggedKeys = new Set();
        for (const check of checks) {
            if (check.type !== checkType)
                continue;
            const key = extraCheckKey(check);
            if (!key || expectedKeys.has(key) || flaggedKeys.has(key))
                continue;
            flaggedKeys.add(key);
            flags.push({
                pluginId: this.id,
                userAgentId,
                humanScore: 0,
                probeId: `extra:${key}`,
                probeBucketId: 'extra',
                checkId: `${key}:${exports.extraCheckName}`,
                checkSignature: '[None expected]',
                invalidCheckSignature: check.signature,
                checkName: exports.extraCheckName,
                checkType,
                checkMeta: check.meta,
                toCheckArgs: check.args,
            });
        }
        return flags;
    }
}
exports.default = Plugin;
// the checkName of a flag for something the reference browsers don't send
exports.extraCheckName = 'Extra';
//# sourceMappingURL=Plugin.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Fs = require("fs");
const Path = require("path");
const getAllPlugins_1 = require("@double-agent/analyze/lib/getAllPlugins");
const index_1 = require("../index");
const ProfileUtils_1 = require("./ProfileUtils");
const replaceDirWhenValid_1 = require("./replaceDirWhenValid");
class ProbesGenerator {
    constructor(profilesDir, userAgentIdsToUse) {
        this.profilePathsMap = {};
        this.totalChecks = 0;
        this.layers = [];
        this.plugins = [];
        // One folder per profile: <userAgentId>, or <userAgentId>@<machine> when several machines profiled one user
        // agent. Each profile file names its own user agent id.
        for (const profileDirName of Fs.readdirSync(profilesDir)) {
            const profileDir = Path.join(profilesDir, profileDirName);
            const userAgentId = (0, ProfileUtils_1.userAgentIdFromProfileDir)(profileDirName);
            if (userAgentIdsToUse && !userAgentIdsToUse.includes(userAgentId))
                continue;
            if (!Fs.lstatSync(profileDir).isDirectory())
                continue;
            (0, ProfileUtils_1.extractProfilePathsMap)(profileDir, profileDirName, this.profilePathsMap);
        }
    }
    run() {
        this.plugins = (0, getAllPlugins_1.default)();
    }
    /**
     * Writes the probes into a copy of the probe data, which replaces it only once every plugin has saved its files:
     * a failure leaves the current probes as they were.
     */
    async save() {
        await (0, replaceDirWhenValid_1.default)(index_1.default.probesDataDir, dir => this.saveTo(dir), dir => this.validate(dir));
    }
    saveTo(probesDataDir) {
        const probeBucketsDir = Path.join(probesDataDir, 'probe-buckets');
        const probesDir = Path.join(probesDataDir, 'probes');
        const probeIdsDir = Path.join(probesDataDir, 'probe-ids');
        // drop the old probes (probe ids stay, so probes keep their ids)
        Fs.rmSync(probeBucketsDir, { recursive: true, force: true });
        Fs.rmSync(probesDir, { recursive: true, force: true });
        if (!Fs.existsSync(probeBucketsDir))
            Fs.mkdirSync(probeBucketsDir, { recursive: true });
        if (!Fs.existsSync(probesDir))
            Fs.mkdirSync(probesDir, { recursive: true });
        if (!Fs.existsSync(probeIdsDir))
            Fs.mkdirSync(probeIdsDir, { recursive: true });
        for (const plugin of this.plugins) {
            console.log('---------------------------------------');
            console.log(`GET PROFILES ${plugin.id}`);
            const profiledProfiles = this.getProfiles(plugin.id);
            console.log(`LOADED ${plugin.id}`);
            plugin.initialize(profiledProfiles);
            console.log(`SAVING ${plugin.id}`);
            const probeBucketsData = JSON.stringify(plugin.probeBuckets, null, 2);
            Fs.writeFileSync(`${probeBucketsDir}/${plugin.id}.json`, probeBucketsData);
            const probesData = JSON.stringify(plugin.probes, null, 2);
            Fs.writeFileSync(`${probesDir}/${plugin.id}.json`, probesData);
            // a new plugin has no probes until real browsers have been profiled with it
            const probeIdsData = JSON.stringify(index_1.default.probeIdsMap[plugin.id] ?? {}, null, 2);
            Fs.writeFileSync(`${probeIdsDir}/${plugin.id}.json`, probeIdsData);
            this.layers.push(...plugin.layers);
            for (const layer of plugin.layers) {
                const probeBuckets = plugin.probeBuckets.filter(x => x.layerId === layer.id);
                const checkCount = probeBuckets.map(p => p.probes.length).reduce((a, b) => a + b, 0);
                this.totalChecks += checkCount;
                console.log(`${layer.name} (${layer.id} has ${probeBuckets.length} probe buckets (${checkCount} checks)`);
            }
        }
        const layersData = JSON.stringify(this.layers, null, 2);
        Fs.writeFileSync(`${probesDataDir}/layers.json`, layersData);
        console.log('======');
        console.log(`${this.totalChecks} TOTAL CHECKS`);
    }
    validate(probesDataDir) {
        (0, replaceDirWhenValid_1.assertJsonFilesParse)(probesDataDir);
        const expected = [Path.join(probesDataDir, 'layers.json')];
        for (const plugin of this.plugins) {
            for (const dir of ['probe-buckets', 'probes', 'probe-ids']) {
                expected.push(Path.join(probesDataDir, dir, `${plugin.id}.json`));
            }
        }
        const missing = expected.filter(x => !Fs.existsSync(x));
        if (missing.length)
            throw new Error(`Probe data is missing ${missing.join(', ')}`);
        if (!this.totalChecks)
            throw new Error('No probes were generated: the profiles made no checks');
    }
    getProfiles(pluginId) {
        const profiles = [];
        if (!this.profilePathsMap[pluginId])
            return profiles;
        Object.values(this.profilePathsMap[pluginId]).forEach(profilePath => {
            const profile = (0, ProfileUtils_1.importProfile)(profilePath);
            profiles.push(profile);
        });
        return profiles;
    }
}
exports.default = ProbesGenerator;
//# sourceMappingURL=ProbesGenerator.js.map
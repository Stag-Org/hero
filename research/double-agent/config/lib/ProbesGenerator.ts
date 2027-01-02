import * as Fs from 'fs';
import * as Path from 'path';
import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';
import getAllPlugins from '@double-agent/analyze/lib/getAllPlugins';
import Plugin from '@double-agent/analyze/lib/Plugin';
import Layer from '@double-agent/analyze/lib/Layer';
import Config from '../index';
import {
  extractProfilePathsMap,
  importProfile,
  IProfilePathsMap,
  userAgentIdFromProfileDir,
} from './ProfileUtils';
import replaceDirWhenValid, { assertJsonFilesParse } from './replaceDirWhenValid';

// GitHub's limit for one file
const maxFileBytes = 100 * 1024 ** 2;

export default class ProbesGenerator {
  private profilePathsMap: IProfilePathsMap = {};
  private totalChecks = 0;
  private layers: Layer[] = [];
  private plugins: Plugin[] = [];

  constructor(profilesDir: string, userAgentIdsToUse?: string[]) {
    const userAgentIds = new Set<string>();
    // One folder per profile: <userAgentId>, or <userAgentId>@<machine> when several machines profiled one user
    // agent. Each profile file names its own user agent id.
    for (const profileDirName of Fs.readdirSync(profilesDir)) {
      const profileDir = Path.join(profilesDir, profileDirName);
      const userAgentId = userAgentIdFromProfileDir(profileDirName);
      if (userAgentIdsToUse && !userAgentIdsToUse.includes(userAgentId)) continue;
      if (!Fs.lstatSync(profileDir).isDirectory()) continue;
      extractProfilePathsMap(profileDir, profileDirName, this.profilePathsMap);
      userAgentIds.add(userAgentId);
    }
    // the probes are bucketed by which of these have them (eg every profiled Chrome)
    Config.userAgentIds = [...userAgentIds];
  }

  public run(): void {
    this.plugins = getAllPlugins();
  }

  /**
   * Writes the probes into a copy of the probe data, which replaces it only once every plugin has saved its files:
   * a failure leaves the current probes as they were.
   */
  public async save(): Promise<void> {
    await replaceDirWhenValid(
      Config.probesDataDir,
      dir => this.saveTo(dir),
      dir => this.validate(dir),
    );
  }

  private saveTo(probesDataDir: string): void {
    const probeBucketsDir = Path.join(probesDataDir, 'probe-buckets');
    const probesDir = Path.join(probesDataDir, 'probes');
    const probeIdsDir = Path.join(probesDataDir, 'probe-ids');
    // drop the old probes (probe ids stay, so probes keep their ids, unless several checks share one)
    Fs.rmSync(probeBucketsDir, { recursive: true, force: true });
    Fs.rmSync(probesDir, { recursive: true, force: true });
    if (!Fs.existsSync(probeBucketsDir)) Fs.mkdirSync(probeBucketsDir, { recursive: true });
    if (!Fs.existsSync(probesDir)) Fs.mkdirSync(probesDir, { recursive: true });
    if (!Fs.existsSync(probeIdsDir)) Fs.mkdirSync(probeIdsDir, { recursive: true });

    for (const plugin of this.plugins) {
      console.log('---------------------------------------');
      console.log(`GET PROFILES ${plugin.id}`);

      const profiledProfiles = this.getProfiles<IBaseProfile>(plugin.id);
      console.log(`LOADED ${plugin.id}`);
      const dropped = dropSharedProbeIds(Config.probeIdsMap[plugin.id] ?? {});
      if (dropped) console.log(`NEW IDS for ${dropped} checks of ${plugin.id} that shared one`);
      plugin.initialize(profiledProfiles);

      console.log(`SAVING ${plugin.id}`);

      const probeBucketsData = JSON.stringify(plugin.probeBuckets, null, 2);
      Fs.writeFileSync(`${probeBucketsDir}/${plugin.id}.json`, probeBucketsData);

      // one probe per line: indented, the DOM probes pass the 100 MB that GitHub accepts in a file (#906)
      const probesData = `[\n${plugin.probes.map(x => JSON.stringify(x)).join(',\n')}\n]\n`;
      Fs.writeFileSync(`${probesDir}/${plugin.id}.json`, probesData);

      // a new plugin has no probes until real browsers have been profiled with it
      const probeIdsData = JSON.stringify(Config.probeIdsMap[plugin.id] ?? {}, null, 2);
      Fs.writeFileSync(`${probeIdsDir}/${plugin.id}.json`, probeIdsData);

      this.layers.push(...plugin.layers);

      for (const layer of plugin.layers) {
        const probeBuckets = plugin.probeBuckets.filter(x => x.layerId === layer.id);
        const checkCount = probeBuckets.map(p => p.probes.length).reduce((a, b) => a + b, 0);
        this.totalChecks += checkCount;
        console.log(
          `${layer.name} (${layer.id} has ${probeBuckets.length} probe buckets (${checkCount} checks)`,
        );
      }
    }

    const layersData = JSON.stringify(this.layers, null, 2);
    Fs.writeFileSync(`${probesDataDir}/layers.json`, layersData);

    console.log('======');
    console.log(`${this.totalChecks} TOTAL CHECKS`);
  }

  private validate(probesDataDir: string): void {
    assertJsonFilesParse(probesDataDir);
    const expected = [Path.join(probesDataDir, 'layers.json')];
    for (const plugin of this.plugins) {
      for (const dir of ['probe-buckets', 'probes', 'probe-ids']) {
        expected.push(Path.join(probesDataDir, dir, `${plugin.id}.json`));
      }
    }
    const missing = expected.filter(x => !Fs.existsSync(x));
    if (missing.length) throw new Error(`Probe data is missing ${missing.join(', ')}`);
    for (const plugin of this.plugins) {
      const path = Path.join(probesDataDir, 'probe-ids', `${plugin.id}.json`);
      const shared = dropSharedProbeIds(JSON.parse(Fs.readFileSync(path, 'utf8')));
      if (shared) throw new Error(`${shared} checks of ${plugin.id} share a probe id with another`);
    }
    const tooLarge = expected.filter(x => Fs.statSync(x).size > maxFileBytes);
    if (tooLarge.length) throw new Error(`GitHub would refuse ${tooLarge.join(', ')}: over 100 MB`);
    if (!this.totalChecks) throw new Error('No probes were generated: the profiles made no checks');
  }

  private getProfiles<TProfile = any>(pluginId: string): TProfile[] {
    const profiles: TProfile[] = [];
    if (!this.profilePathsMap[pluginId]) return profiles;

    Object.values(this.profilePathsMap[pluginId]).forEach(profilePath => {
      const profile = importProfile<TProfile>(profilePath);
      profiles.push(profile as TProfile);
    });

    return profiles;
  }
}

/**
 * Probes are stored by id, so checks that share one replace each other's probe (#906: ids saved before #218 was fixed).
 * The first check keeps the id. The others lose theirs, and get a new one when their probe is created.
 * Returns how many lost theirs.
 */
export function dropSharedProbeIds(idsBySignature: { [signature: string]: string }): number {
  const seen = new Set<string>();
  let dropped = 0;
  for (const [signature, id] of Object.entries(idsBySignature)) {
    if (seen.has(id)) {
      delete idsBySignature[signature];
      dropped += 1;
    }
    seen.add(id);
  }
  return dropped;
}

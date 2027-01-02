import * as Fs from 'fs';
import * as Path from 'path';
import RealUserAgents, { IUserAgentMeta } from '@stag-org/real-user-agents';
import Plugin from '@double-agent/collect/lib/Plugin';
import { gunzipSync } from 'zlib';
import { profileDataDir } from './paths';

export default class BrowserProfiler {
  public static get dataDir(): string {
    return Path.resolve(profileDataDir);
  }

  public static get profilesDir(): string {
    return Path.join(this.dataDir, 'profiles');
  }

  public static get profiledDoms(): string {
    return Path.join(this.dataDir, 'profiled-doms');
  }

  // One folder per user agent. Folders named <userAgentId>@<machine> are extra machines' profiles of the same user
  // agent: only DoubleAgent reads them (see runSelfHosted's MACHINE_NAME).
  public static get userAgentIds(): string[] {
    return Fs.readdirSync(this.profilesDir).filter(
      x => !x.startsWith('.') && !x.includes('@') && isDirectory(this.userAgentDir(x)),
    );
  }

  public static userAgentDir(userAgentId: string): string {
    return Path.join(this.profilesDir, userAgentId);
  }

  public static init(): void {
    const baseProfilesDir = this.profilesDir;
    if (!Fs.existsSync(baseProfilesDir)) Fs.mkdirSync(baseProfilesDir, { recursive: true });
  }

  public static loadDataFile<T>(relativePath: string): T {
    const absolutePath = Path.resolve(this.dataDir, relativePath);
    return JSON.parse(Fs.readFileSync(absolutePath, 'utf8'));
  }

  public static extractMetaFromUserAgentId(userAgentId: string): IUserAgentMeta {
    return RealUserAgents.extractMetaFromUserAgentId(userAgentId);
  }

  public static getProfile<TProfile = any>(pluginId: string, userAgentId: string): TProfile {
    const profileDir = `${this.profilesDir}/${userAgentId}`;
    const defaultProfilePath = `${profileDir}/${pluginId}.json`;

    if (Fs.existsSync(defaultProfilePath)) {
      return importProfile<TProfile>(defaultProfilePath);
    }
    // only the gzipped file (#225)
    if (Fs.existsSync(`${defaultProfilePath}.gz`)) {
      return importProfile<TProfile>(`${defaultProfilePath}.gz`);
    }

    const profilePaths: any = {};
    for (const fileName of Fs.readdirSync(profileDir)) {
      if (
        (!fileName.endsWith('.json') && !fileName.endsWith('.json.gz')) ||
        fileName.startsWith('_')
      )
        continue;
      const profilePath = Path.join(profileDir, fileName);
      const [foundPluginId, filenameSuffix] = fileName
        .replace('.json', '')
        .replace('.gz', '')
        .split('--');
      if (foundPluginId === pluginId && filenameSuffix) {
        profilePaths[filenameSuffix] = profilePath;
      }
    }
    if (Object.keys(profilePaths).length) {
      const profile = importProfile<TProfile>(profilePaths);
      return profile as TProfile;
    }
  }

  public static getProfiles<TProfile = any>(pluginId: string): TProfile[] {
    const profiles: TProfile[] = [];

    this.userAgentIds.forEach(userAgentId => {
      const profile = this.getProfile(pluginId, userAgentId);
      if (profile) profiles.push(profile);
    });

    return profiles;
  }

  /**
   * Deletes these plugins' profiles, so the next run collects them again. With BROWSER_ID set (eg chrome-158), only
   * that browser's. Profiles from further machines (folders named <userAgentId>@<machine>) are left alone.
   */
  public static cleanPluginProfiles(pluginIds: string[]): void {
    for (const userAgentId of this.userAgentIds) {
      if (process.env.BROWSER_ID && !userAgentId.includes(process.env.BROWSER_ID)) continue;
      const profileDir = this.userAgentDir(userAgentId);
      if (!Fs.existsSync(profileDir)) continue;

      for (const fileName of Fs.readdirSync(profileDir)) {
        // eg tls-clienthello.json, or browser-dom-environment--https.json.gz
        if (!pluginIds.some(x => fileName.startsWith(`${x}.`) || fileName.startsWith(`${x}--`)))
          continue;

        Fs.unlinkSync(Path.join(profileDir, fileName));
      }
    }
  }

  public static findMissingPlugins(userAgentId: string, plugins: Plugin[]): string[] {
    const userAgentDir = this.userAgentDir(userAgentId);
    const names = Fs.existsSync(userAgentDir)
      ? Fs.readdirSync(userAgentDir, { withFileTypes: true })
          .filter(file => file.isFile() && /\.json(\.gz)?$/.test(file.name))
          .map(file => file.name.replace(/\.json(\.gz)?$/, ''))
      : [];
    const outputs = [...new Set(names)];
    const needsRerun: string[] = [];
    for (const plugin of plugins) {
      if (!plugin.pagesByAssignmentType.Individual.length) continue;
      const count = outputs.filter(
        name => name === plugin.id || name.startsWith(plugin.id + '--'),
      ).length;
      if (count < plugin.outputFiles) needsRerun.push(plugin.id);
    }
    return needsRerun;
  }

  public static isMissingPlugins(
    userAgentId: string,
    plugins: Plugin[],
    rerunPluginIds: string[],
  ): boolean {
    const missing = this.findMissingPlugins(userAgentId, plugins);
    return missing.some(id => !rerunPluginIds.length || rerunPluginIds.includes(id));
  }
}

// HELPERS

function importProfile<TProfile>(profilePath: IProfilePath): TProfile {
  if (typeof profilePath === 'string') {
    let rawData = Fs.readFileSync(profilePath);
    try {
      if (profilePath.endsWith('.gz')) {
        rawData = gunzipSync(rawData);
      }
      if (!rawData.length) return null;
      return JSON.parse(rawData.toString()) as TProfile;
    } catch (error) {
      console.log(profilePath);
      throw error;
    }
  } else {
    const dataByFilenameSuffix: any = {};
    let profile;
    for (const filenameSuffix of Object.keys(profilePath)) {
      profile = importProfile<TProfile>(profilePath[filenameSuffix]);
      dataByFilenameSuffix[filenameSuffix] = profile.data;
    }
    profile.data = dataByFilenameSuffix;
    return profile as TProfile;
  }
}

type IProfilePath = string | { [filenameSuffix: string]: string };

function isDirectory(path: string): boolean {
  return Fs.lstatSync(path).isDirectory();
}

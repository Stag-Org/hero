import * as Fs from 'fs';
import * as Path from 'path';
import { gunzipSync } from 'zlib';

/**
 * A profile folder is named after its user agent id, plus "@<machine>" when several machines profiled the same user
 * agent (eg mac-os-15--chrome-158-0@studio).
 */
export function userAgentIdFromProfileDir(profileDirName: string): string {
  return profileDirName.split('@')[0];
}

export function extractProfilePathsMap(
  profileDir: string,
  userAgentId: string,
  profilePathsMap: IProfilePathsMap = {},
): IProfilePathsMap {
  const fileNames = Fs.readdirSync(profileDir);
  for (const fileName of fileNames) {
    if (fileName.startsWith('_')) continue;
    // browser-profile-data stores large profiles (the DOM environment) gzipped
    const isGzipped = fileName.endsWith('.json.gz');
    if (!fileName.endsWith('.json') && !isGzipped) continue;
    // a run that already unzipped a profile keeps both files: read the plain one
    if (isGzipped && fileNames.includes(fileName.replace(/\.gz$/, ''))) continue;
    const [pluginId, filenameSuffix] = fileName.replace(/\.json(\.gz)?$/, '').split('--');
    const profilePath = Path.join(profileDir, fileName);
    profilePathsMap[pluginId] = profilePathsMap[pluginId] || {};
    if (filenameSuffix) {
      profilePathsMap[pluginId][userAgentId] ??= {};
      profilePathsMap[pluginId][userAgentId][filenameSuffix] = profilePath;
    } else {
      profilePathsMap[pluginId][userAgentId] = profilePath;
    }
  }
  return profilePathsMap;
}

export function importProfile<TProfile>(profilePath: IProfilePath): TProfile {
  if (typeof profilePath === 'string') {
    const rawData = readProfileFile(profilePath);
    try {
      return JSON.parse(rawData) as TProfile;
    } catch (error) {
      console.log(profilePath);
      throw error;
    }
  } else {
    const dataByFilenameSuffix: any = {};
    let profile;
    for (const filenameSuffix of Object.keys(profilePath)) {
      const rawData = readProfileFile(profilePath[filenameSuffix]);
      try {
        profile = JSON.parse(rawData);
      } catch (error) {
        console.log(profilePath[filenameSuffix]);
        throw error;
      }
      dataByFilenameSuffix[filenameSuffix] = profile.data;
    }
    profile.data = dataByFilenameSuffix;
    return profile as TProfile;
  }
}

function readProfileFile(path: string): string {
  if (path.endsWith('.gz')) return gunzipSync(Fs.readFileSync(path)).toString('utf8');
  return Fs.readFileSync(path, 'utf8');
}

export interface IProfilePathsMap {
  [pluginId: string]: {
    [userAgentId: string]: IProfilePath;
  };
}

export type IProfilePath = string | { [filenameSuffix: string]: string };

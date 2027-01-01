import { promises as Fs } from 'fs';
import * as Path from 'path';
import Config from '@double-agent/config';
import { userAgentIdFromProfileDir } from '@double-agent/config/lib/ProfileUtils';
import RealUserAgents from '@stag-org/real-user-agents';
import publishDirectory from './publishDirectory';
import IUserAgentConfig from '../interfaces/IUserAgentConfig';

export default async function importBrowserProfiles(
  profilesDir: string,
  userAgentConfig: IUserAgentConfig,
): Promise<void> {
  const sourceProfilesDir = Path.join(Config.profilesDataDir, 'profiles');

  await publishDirectory(profilesDir, /^.+--.+$/, async staging => {
    for (const profileDirName of await Fs.readdir(sourceProfilesDir)) {
      // <userAgentId>, or <userAgentId>@<machine> when several machines profiled one user agent
      const userAgentId = userAgentIdFromProfileDir(profileDirName);
      if (!userAgentConfig.browserIds.some(x => userAgentId.includes(x))) {
        continue;
      }

      const userAgent = RealUserAgents.getId(userAgentId);
      if (!userAgent) {
        throw new Error(`${userAgentId} not supported by RealUserAgents`);
      }

      const fromDir = `${sourceProfilesDir}/${profileDirName}`;
      const toDir = `${staging}/${profileDirName}`;
      await copyDir(fromDir, toDir);
    }
  });
}

async function copyDir(fromDir: string, toDir: string): Promise<void> {
  await Fs.mkdir(toDir, { recursive: true });
  for (const fileNameToCopy of await Fs.readdir(fromDir)) {
    await Fs.copyFile(`${fromDir}/${fileNameToCopy}`, `${toDir}/${fileNameToCopy}`);
  }
}

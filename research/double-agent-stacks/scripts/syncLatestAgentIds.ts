import '@stag-org/commons/lib/SourceMapSupport';
import { defaultBrowserEngine } from '@stag-org/default-browser-emulator';
import IUserAgentConfig from '@double-agent/runner/interfaces/IUserAgentConfig';
import { userAgentIdFromProfileDir } from '@double-agent/config/lib/ProfileUtils';
import Config from '@double-agent/config';
import * as Fs from 'fs';
import * as Path from 'path';
import { getExternalDataPath } from '../paths';

const { name, majorVersion } = defaultBrowserEngine;
const currentBrowserId = defaultBrowserEngine.id;

/**
 * The newest older Chrome that has reference profiles. Versions are skipped (eg Chrome 144 to 157 have none), so
 * "the default minus one" can name a Chrome nobody profiled.
 */
function previousProfiledBrowserId(): string {
  const profilesDir = Path.join(Config.profilesDataDir, 'profiles');
  const pattern = new RegExp(`--${name}-(\\d+)-0$`);
  const majors = Fs.existsSync(profilesDir)
    ? Fs.readdirSync(profilesDir)
        .map(x => Number(userAgentIdFromProfileDir(x).match(pattern)?.[1]))
        .filter(x => x && x < majorVersion)
    : [];
  const previous = majors.length ? Math.max(...majors) : majorVersion - 1;
  return `${name}-${previous}-0`;
}

const agents: IUserAgentConfig = {
  browserIds: [currentBrowserId, previousProfiledBrowserId()],
};

Fs.writeFileSync(getExternalDataPath('userAgentConfig.json'), JSON.stringify(agents, null, 2));

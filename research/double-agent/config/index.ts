import * as Fs from 'fs';
import * as Path from 'path';
import { createOsIdFromUserAgentString } from '@stag-org/real-user-agents/lib/OsUtils';
import { createBrowserIdFromUserAgentString } from '@stag-org/real-user-agents/lib/BrowserUtils';
import RealUserAgents from '@stag-org/real-user-agents';
import { parseEnvInt } from '@stag-org/commons/lib/envUtils';
import * as Paths from './paths';
import * as browserstackIndicators from './data/path-patterns/browserstack-indicators.json';
import * as instanceVariations from './data/path-patterns/instance-variations.json';
import * as devtoolsIndicators from './data/path-patterns/devtools-indicators.json';
import * as locationVariations from './data/path-patterns/location-variations.json';
import * as windowVariations from './data/path-patterns/window-variations.json';
import { probesDataDir, rootDir } from './paths';

const env = process.env;

/////// /////////////////////////////////////////////////////////////////////////////////////

export function createUserAgentIdFromString(userAgentString: string): string {
  const osKey = createOsIdFromUserAgentString(userAgentString);
  const browserKey = createBrowserIdFromUserAgentString(userAgentString);
  return createUserAgentIdFromIds(osKey, browserKey);
}

export function createUserAgentIdFromIds(osId: string, browserId: string): string {
  return `${osId}--${browserId}`;
}

interface IProbeIdsMap {
  [pluginId: string]: {
    [checkSignature: string]: string;
  };
}

let probeIdsMap: IProbeIdsMap;

/////// /////////////////////////////////////////////////////////////////////////////////////

export default class Config {
  static userAgentIds: string[] = [];
  static dataDir = Path.join(rootDir, 'data');

  // copied from browser-profiler: beside the repository (research/double-agent/config is four folders down);
  // DA_PROFILES_DATA_DIR overrides it (a clone of Stag-Org/browser-profile-data)
  static profilesDataDir = env.DA_PROFILES_DATA_DIR
    ? Path.resolve(env.DA_PROFILES_DATA_DIR)
    : Path.resolve(Paths.rootDir, '../../../..', 'browser-profile-data');

  static collect = {
    port: parseEnvInt(env.COLLECT_PORT),
    domains: {
      MainDomain: env.MAIN_DOMAIN,
      SubDomain: env.SUB_DOMAIN,
      TlsDomain: env.TLS_DOMAIN,
      CrossDomain: env.CROSS_DOMAIN,
    },
    shouldGenerateProfiles: parseEnvBool(env.GENERATE_PROFILES),
    pluginStartingPort: parseEnvInt(env.PLUGIN_STARTING_PORT),
    pluginMaxPort: parseEnvInt(env.PLUGIN_MAX_PORT) || 20000,
    sessionTtlMs: parseEnvInt(env.COLLECT_SESSION_TTL_MS) ?? 60 * 60 * 1000,
    // sessions per pick type in an over-time run (one scraper's sessions, judged together)
    overTimeSessionCount: parseEnvInt(env.DA_OVER_TIME_SESSIONS) || 100,

    // collect plugins
    tcpNetworkDevice: env.TCP_NETWORK_DEVICE,
    tcpDebug: parseEnvBool(env.TCP_DEBUG),
    tlsPrintRaw: parseEnvBool(env.TLS_PRINT_RAW),
    // UDP port of the WebRTC plugin's STUN server; unset uses Google's STUN server instead
    stunPort: parseEnvInt(env.STUN_PORT),
    // a MaxMind-format city database for the ip-location plugin; unset leaves the plugin out
    geoIpDb: env.DA_GEOIP_DB,

    // path to letsencrypt certs
    enableLetsEncrypt: parseEnvBool(env.LETSENCRYPT),

    // collect-controller: the token every request must send ("Authorization: Bearer <token>"). Without one it
    // only listens on a loopback address.
    controllerToken: env.DA_CONTROLLER_TOKEN || undefined,
    // the address collect-controller listens on. Unset: every interface with a token, 127.0.0.1 without
    controllerListenHost: env.DA_CONTROLLER_LISTEN_HOST || undefined,
  };

  static runner = {
    assignmentsHost: env.DA_COLLECT_CONTROLLER_HOST,
    // sent to collect-controller with every request
    controllerToken: env.DA_CONTROLLER_TOKEN || undefined,
  };

  static readonly probesDataDir = probesDataDir;

  static get probeIdsMap(): IProbeIdsMap {
    if (!this.probesDataDir) {
      throw new Error('probesDataDir must be set');
    }
    if (!probeIdsMap) {
      const loaded: IProbeIdsMap = {};
      const probeIdsDir = Path.join(this.probesDataDir, 'probe-ids');
      if (Fs.existsSync(probeIdsDir)) {
        for (const fileName of Fs.readdirSync(probeIdsDir)) {
          const matches = fileName.match(/^(.+)\.json$/);
          if (!matches) continue;
          const pluginId = matches[1];
          loaded[pluginId] = JSON.parse(Fs.readFileSync(`${probeIdsDir}/${fileName}`, 'utf8'));
        }
      }
      probeIdsMap = loaded;
    }
    return probeIdsMap;
  }

  static get browserNames(): string[] {
    const names = this.userAgentIds.map(
      userAgentId => RealUserAgents.extractMetaFromUserAgentId(userAgentId).browserName,
    );
    return Array.from(new Set(names));
  }

  static get osNames(): string[] {
    const names = this.userAgentIds.map(
      userAgentId => RealUserAgents.extractMetaFromUserAgentId(userAgentId).operatingSystemName,
    );
    return Array.from(new Set(names));
  }

  static findUserAgentIdsByName(name: string): string[] {
    return this.userAgentIds.filter(userAgentId => {
      const meta = RealUserAgents.extractMetaFromUserAgentId(userAgentId);
      return [meta.operatingSystemName, meta.browserName].includes(name);
    });
  }

  static getProfilerIndicators(): typeof browserstackIndicators {
    return browserstackIndicators;
  }

  static getDevtoolsIndicators(): typeof devtoolsIndicators {
    return devtoolsIndicators;
  }

  static isVariationPath(path: string): boolean {
    // the window.navigator.userAgent pattern matches it too, but its values don't vary between machines
    if (path.startsWith(userAgentDataPath)) return false;
    if (instanceVariations.changed.some(pattern => pathIsPatternMatch(path, pattern))) return true;
    if (instanceVariations.extraChanged.some(pattern => pathIsPatternMatch(path, pattern)))
      return true;
    if (locationVariations.changed.some(pattern => pathIsPatternMatch(path, pattern))) return true;
    if (locationVariations.extraChanged.some(pattern => pathIsPatternMatch(path, pattern)))
      return true;
    if (windowVariations.changed.some(pattern => pathIsPatternMatch(path, pattern))) return true;
    if (windowVariations.extraChanged.some(pattern => pathIsPatternMatch(path, pattern)))
      return true;
    return false;
  }

  static shouldIgnorePathValue(path: string): boolean {
    if (devtoolsIndicators.added.some(pattern => pathIsPatternMatch(path, pattern))) return true;
    if (devtoolsIndicators.extraAdded.some(pattern => pathIsPatternMatch(path, pattern)))
      return true;
    if (devtoolsIndicators.extraChanged.some(pattern => pathIsPatternMatch(path, pattern)))
      return true;
    if (browserstackIndicators.changedOrder.some(pattern => pathIsPatternMatch(path, pattern)))
      return true;

    if (this.isVariationPath(path)) return true;
    return false;
  }
}

export const userAgentDataPath = 'window.navigator.userAgentData';

export function pathIsPatternMatch(path: string, pattern: string): boolean {
  if (pattern.charAt(0) === '*') {
    return path.includes(pattern.substr(1));
  }
  return path.startsWith(pattern);
}

function parseEnvBool(envvar: string): boolean {
  if (envvar === '1' || envvar?.toLowerCase() === 'true' || envvar?.toLowerCase() === 'yes')
    return true;
  return false;
}

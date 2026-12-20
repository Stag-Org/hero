import * as Fs from 'fs';
import IUserAgentOption from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import { convertMacOsVersionString } from '@stag-org/real-user-agents/lib/OsUtils';
import getLocalOperatingSystemMeta from '@stag-org/real-user-agents/lib/getLocalOperatingSystemMeta';
import { findClosestVersionMatch } from '@stag-org/real-user-agents/lib/VersionUtils';
import IBrowserData, {
  IDataBrowserConfig,
  IDataClienthello,
  IDataCodecs,
  IDataDomPolyfill,
  IDataWorkerDomPolyfill,
  IDataFonts,
  IDataHeaders,
  IDataHttp2Settings,
  IDataSpeechVoices,
  IDataUserAgentHints,
  IDataWindowChrome,
  IDataWindowFraming,
  IDataWindowNavigator,
} from '../interfaces/IBrowserData';
import DataLoader, { loadData } from './DataLoader';

export default class BrowserData implements IBrowserData {
  public static localOsMeta = getLocalOperatingSystemMeta();
  private readonly dataLoader: DataLoader;
  private readonly baseDataDir: string;
  private readonly osDataDir: string;
  private domPolyfillFilename?: string;

  constructor(dataLoader: DataLoader, userAgentOption: IUserAgentOption) {
    const browserId = createBrowserId(userAgentOption);
    const os = getOperatingSystemParts(userAgentOption);
    this.dataLoader = dataLoader;
    this.baseDataDir = `${dataLoader.dataDir}/as-${browserId}`;
    this.osDataDir = `${this.baseDataDir}/as-${createOsId(userAgentOption)}`;
    if (!this.dataLoader.isSupportedEmulatorOs(this.osDataDir)) {
      const otherVersions = this.dataLoader.getBrowserOperatingSystemVersions(browserId, os.name);
      if (!otherVersions?.length) {
        throw new Error(`${browserId} has no emulation data for ${os.name}`);
      }
      const closestVersionMatch = findClosestVersionMatch(os.version, otherVersions);
      this.osDataDir = `${this.baseDataDir}/as-${os.name}-${closestVersionMatch}`;
    }
  }

  public get pkg(): any {
    return this.dataLoader.pkg;
  }

  public get headers(): IDataHeaders {
    return loadData(`${this.baseDataDir}/headers.json`);
  }

  public get windowBaseFraming(): IDataWindowFraming {
    return loadData(`${this.baseDataDir}/window-base-framing.json`);
  }

  public get browserConfig(): IDataBrowserConfig {
    return loadData(`${this.baseDataDir}/config.json`);
  }

  public get clienthello(): IDataClienthello {
    return loadData(`${this.osDataDir}/clienthello.json`);
  }

  public get codecs(): IDataCodecs {
    return loadData(`${this.osDataDir}/codecs.json`);
  }

  public get userAgentHints(): IDataUserAgentHints | undefined {
    const path = `${this.osDataDir}/user-agent-hints.json`;
    if (!Fs.existsSync(path)) return undefined;
    return loadData(path);
  }

  public get speech(): IDataSpeechVoices {
    return loadData(`${this.osDataDir}/browser-speech.json`);
  }

  public get fonts(): IDataFonts {
    return loadData(`${this.osDataDir}/browser-fonts.json`);
  }

  public get http2Settings(): IDataHttp2Settings {
    return loadData(`${this.osDataDir}/http2-session.json`);
  }

  public get windowChrome(): IDataWindowChrome | undefined {
    try {
      return loadData(`${this.osDataDir}/window-chrome.json`);
    } catch (e) {
      return undefined;
    }
  }

  public get windowFraming(): IDataWindowFraming {
    return loadData(`${this.osDataDir}/window-framing.json`);
  }

  public get windowNavigator(): IDataWindowNavigator {
    return loadData(`${this.osDataDir}/window-navigator.json`);
  }

  /**
   * The workers' polyfill for this host (#271): dom-polyfill-workers-when-runtime-<os>.json, made only from hosts that
   * have their workers profiled (Linux).
   */
  public get workerDomPolyfill(): IDataWorkerDomPolyfill | undefined {
    const path = `${this.osDataDir}/dom-polyfill-workers-when-runtime-${BrowserData.localOsMeta.name}.json`;
    if (!Fs.existsSync(path)) return undefined;
    return loadData(path);
  }

  public get domPolyfill(): IDataDomPolyfill | undefined {
    try {
      this.domPolyfillFilename ??= extractPolyfillFilename(this.osDataDir);
      return loadData(`${this.osDataDir}/${this.domPolyfillFilename}`);
    } catch (e) {
      return undefined;
    }
  }
}

const polyfillFilesByDatadir: {
  [dataDir: string]: { [osName: string]: { [osVersion: string]: string } };
} = {};

function extractPolyfillFilename(dataDir: string): string {
  let filenameMap = polyfillFilesByDatadir[dataDir];
  const localOsMeta = BrowserData.localOsMeta;
  if (!filenameMap) {
    filenameMap = {};
    polyfillFilesByDatadir[dataDir] = filenameMap;
    for (const filename of Fs.readdirSync(dataDir)) {
      const matches = filename.match(/^dom-polyfill-when-runtime-([a-z-]+)(-([0-9-]+))?.json$/);
      if (!matches) continue;

      const [osName, _, osVersion] = matches.slice(1); // eslint-disable-line @typescript-eslint/naming-convention,@typescript-eslint/no-unused-vars
      filenameMap[osName] = filenameMap[osName] || {};
      filenameMap[osName][osVersion || 'ALL'] = filename;
    }
  }

  if (!filenameMap[localOsMeta.name]) {
    throw new Error(`Your OS (${localOsMeta.name}) is not supported by this emulator.`);
  }

  const versionMatch = findClosestVersionMatch(
    localOsMeta.version,
    Object.keys(filenameMap[localOsMeta.name]),
  );

  if (!versionMatch) {
    throw new Error(
      `Emulator could not find a version match for ${localOsMeta.name} ${localOsMeta.version}`,
    );
  }

  return filenameMap[localOsMeta.name][versionMatch];
}

export function createOsId(userAgentOption: IUserAgentOption): string {
  const parts = getOperatingSystemParts(userAgentOption);
  return `${parts.name}-${parts.version}`;
}

export function createBrowserId(userAgentOption: IUserAgentOption): string {
  const { browserName, browserVersion } = userAgentOption;
  return [browserName, browserVersion.major, browserVersion.minor].filter(x => x).join('-');
}

function getOperatingSystemParts(userAgentOption: IUserAgentOption): {
  name: string;
  version: string;
} {
  const { operatingSystemCleanName: name, operatingSystemVersion: version } = userAgentOption;
  let { major, minor } = version;

  if (name.startsWith('mac')) {
    [major, minor] = convertMacOsVersionString([major, minor].filter(x => x).join('.')).split('.');
  }
  if (name.startsWith('win') && version.minor === '0') {
    minor = '';
  }
  const finalVersion = [major, minor].filter(x => x).join('-');
  return { name, version: finalVersion };
}

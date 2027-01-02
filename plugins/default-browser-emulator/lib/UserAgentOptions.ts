import { UAParser } from 'ua-parser-js';
import { pickRandom } from '@stag-org/commons/lib/utils';
import IUserAgentOption, {
  IVersion,
} from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import RealUserAgents from '@stag-org/real-user-agents';
import UserAgent from '@stag-org/real-user-agents/lib/UserAgent';
import findUaClientHintsPlatformVersion from '@stag-org/real-user-agents/lib/findUaClientHintsPlatformVersion';
import DataLoader from './DataLoader';
import UserAgentSelector from './UserAgentSelector';
import { createBrowserId, createOsId } from './BrowserData';
import BrowserEngineOptions from './BrowserEngineOptions';

export default class UserAgentOptions {
  private static parsedCached: { [uaString: string]: IUserAgentOption } = {};
  private installedUserAgentOptions?: UserAgent[];
  private readonly defaultBrowserUserAgentOptions: UserAgent[];

  public get installedOptions(): UserAgent[] {
    if (!this.installedUserAgentOptions) {
      const enginesByNameVersion = new Set<string>();
      for (const engine of this.browserEngineOptions.installedOptions) {
        enginesByNameVersion.add(engine.id);
      }

      this.installedUserAgentOptions = [];
      for (const userAgent of RealUserAgents.all()) {
        if (!enginesByNameVersion.has(userAgent.browserId)) continue;
        // BrowserData needs data of the same operating system (it picks the closest version)
        const osVersions = this.dataLoader.getBrowserOperatingSystemVersions(
          userAgent.browserId,
          cleanName(userAgent.operatingSystemName),
        );
        if (osVersions?.length) this.installedUserAgentOptions.push(userAgent);
      }
    }
    return this.installedUserAgentOptions;
  }

  constructor(
    protected dataLoader: DataLoader,
    protected browserEngineOptions: BrowserEngineOptions,
  ) {
    const defaultBrowserEngine = browserEngineOptions.default;
    this.defaultBrowserUserAgentOptions = this.installedOptions.filter(
      x => x.browserId === defaultBrowserEngine?.id,
    );
  }

  public getDefaultAgentOption(): IUserAgentOption {
    return UserAgentOptions.random(this.defaultBrowserUserAgentOptions);
  }

  public hasDataSupport(userAgentOption: IUserAgentOption): boolean {
    const browserId = createBrowserId(userAgentOption);
    const osId = createOsId(userAgentOption);

    return this.dataLoader.isInstalledBrowserAndOs(browserId, osId);
  }

  public findClosestInstalledToUserAgentString(userAgentString: string): IUserAgentOption {
    // otherwise parse the agent
    let userAgent = UserAgentOptions.parse(userAgentString);
    const browserId = createBrowserId(userAgent);
    const osId = createOsId(userAgent);
    if (
      !this.dataLoader.isInstalledBrowserAndOs(browserId, osId) ||
      !this.browserEngineOptions.installedOptions.some(x => x.id === browserId)
    ) {
      userAgent = this.findClosestInstalled(userAgent);
      userAgent.string = userAgentString;
    } else {
      this.fillReducedVersion(userAgent);
    }

    if (!UserAgentOptions.canTrustOsVersionForAgentString(userAgent)) {
      UserAgentOptions.replaceOperatingSystem(userAgent, this.installedOptions);
    }
    return userAgent;
  }

  public findClosestInstalled(userAgent: IUserAgentOption): IUserAgentOption {
    const id = createBrowserId(userAgent);
    let filteredOptions = this.installedOptions.filter(x => x.browserId === id);
    // if none on this version, go to default
    if (!filteredOptions.length) filteredOptions = this.defaultBrowserUserAgentOptions;

    const withOs = filteredOptions.filter(
      x => cleanName(x.operatingSystemName) === userAgent.operatingSystemCleanName,
    );
    if (!withOs.length) return UserAgentOptions.random(filteredOptions);

    const isMac = userAgent.operatingSystemCleanName === 'mac-os';
    const compareTo = (x: UserAgent, version: IVersion): number =>
      compareOsVersions(x.operatingSystemVersion, version, isMac);
    const equalOrNewer = withOs.filter(x => compareTo(x, userAgent.operatingSystemVersion) >= 0);
    // a frozen operating system version stands for any newer one
    if (equalOrNewer.length && !UserAgentOptions.canTrustOsVersionForAgentString(userAgent)) {
      return UserAgentOptions.random(equalOrNewer);
    }

    // the oldest of the newer versions, or the newest of the older ones
    const closest = equalOrNewer.length
      ? equalOrNewer.reduce((a, b) => (compareTo(b, a.operatingSystemVersion) < 0 ? b : a))
      : withOs.reduce((a, b) => (compareTo(b, a.operatingSystemVersion) > 0 ? b : a));
    return UserAgentOptions.random([closest]);
  }

  public findWithSelector(selectors: UserAgentSelector): IUserAgentOption | null {
    const filteredOptions = this.installedOptions.filter(selectors.isMatch);

    if (!filteredOptions.length) return null;

    const userAgent = pickRandom(filteredOptions);
    return UserAgentOptions.convertToUserAgentOption(
      userAgent,
      selectors.matchingPatches(userAgent),
    );
  }

  /**
   * Chrome's user agent strings end in N.0.0.0. Its client hints still have the full version, so take a real one.
   */
  private fillReducedVersion(userAgent: IUserAgentOption): void {
    const { browserVersion, operatingSystemCleanName } = userAgent;
    const hasBuild = !!browserVersion.build && browserVersion.build !== '0';
    if (hasBuild && browserVersion.patch !== undefined) return;
    const id = createBrowserId(userAgent);
    const agents = this.installedOptions.filter(x => x.browserId === id);
    const agent =
      agents.find(x => cleanName(x.operatingSystemName) === operatingSystemCleanName) ?? agents[0];
    if (!agent) return;
    const { build, patch } = UserAgentOptions.convertToUserAgentOption(agent).browserVersion;
    userAgent.browserVersion = { ...browserVersion, build, patch };
  }

  // a copy each time: callers adjust the versions for their session
  private static parse(userAgentString: string): IUserAgentOption {
    this.parsedCached[userAgentString] ??= this.parseUncached(userAgentString);
    const parsed = this.parsedCached[userAgentString];
    return {
      ...parsed,
      browserVersion: { ...parsed.browserVersion },
      operatingSystemVersion: { ...parsed.operatingSystemVersion },
    };
  }

  private static parseUncached(userAgentString: string): IUserAgentOption {
    const uaParser = new UAParser(userAgentString);
    const uaBrowser = uaParser.getBrowser();
    const uaOs = uaParser.getOS();

    const [browserVersionMajor, browserVersionMinor, browserVersionBuild, browserVersionPatch] =
      uaBrowser.version?.split('.') ?? [];
    const browserName = cleanName(uaBrowser.name || '');

    let [osVersionMajor, osVersionMinor, osVersionPatch]: (string | undefined)[] =
      uaOs.version?.split('.') ?? [];
    const operatingSystemCleanName = cleanName(uaOs.name || '');
    if (
      operatingSystemCleanName === 'mac-os' &&
      osVersionMajor === '10' &&
      osVersionMinor === '16'
    ) {
      osVersionMajor = '11';
      osVersionMinor = undefined;
    }

    const ua: IUserAgentOption = {
      browserName,
      browserVersion: {
        major: browserVersionMajor ?? '1',
        minor: browserVersionMinor ?? '0',
        build: browserVersionBuild,
        patch: browserVersionPatch,
      },
      operatingSystemCleanName,
      operatingSystemVersion: {
        major: osVersionMajor,
        minor: osVersionMinor,
        patch: osVersionPatch,
      },
      // replaced below for Chrome; empty when the UA string has no OS version
      uaClientHintsPlatformVersion: uaOs.version ?? '',
      string: userAgentString,
    };
    if (browserName.toLowerCase() === 'chrome' && Number(browserVersionMajor) > 89) {
      const platformVersions = findUaClientHintsPlatformVersion(createOsId(ua));
      if (platformVersions.length) {
        ua.uaClientHintsPlatformVersion = pickRandom(platformVersions);
      }
    }

    return ua;
  }

  private static random(dataUserAgentOptions: UserAgent[]): IUserAgentOption {
    const dataUserAgentOption = pickRandom(dataUserAgentOptions);
    return this.convertToUserAgentOption(dataUserAgentOption);
  }

  private static convertToUserAgentOption(
    agent: UserAgent,
    stablePatchVersions = agent.stablePatchVersions,
  ): IUserAgentOption {
    let patch = agent.browserBaseVersion[3];
    const [major, minor, build] = agent.browserBaseVersion.map(String);
    if (stablePatchVersions.length) {
      patch = pickRandom(stablePatchVersions);
    }
    const uaClientHintsPlatformVersion = this.pickPlatformVersion(agent);

    const userAgent = {
      browserName: cleanName(agent.browserName),
      browserVersion: { major, minor, build, patch: String(patch) },
      operatingSystemCleanName: cleanName(agent.operatingSystemName),
      operatingSystemVersion: { ...agent.operatingSystemVersion },
      uaClientHintsPlatformVersion,
      string: UserAgent.parse(agent, patch, uaClientHintsPlatformVersion),
    } as IUserAgentOption;

    const parsed = this.parse(userAgent.string);

    if (this.canTrustOsVersionForAgentString(parsed)) {
      userAgent.operatingSystemVersion = parsed.operatingSystemVersion;
    } else {
      this.chooseOsPatchValue(userAgent);
    }
    return userAgent;
  }

  private static pickPlatformVersion(agent: UserAgent): string {
    if (agent.uaClientHintsPlatformVersions.length) {
      return pickRandom(agent.uaClientHintsPlatformVersions);
    }
    const { major, minor, build } = agent.operatingSystemVersion;
    return [major, minor, build].filter(x => x !== undefined && x !== null).join('.');
  }

  private static canTrustOsVersionForAgentString(agentOption: IUserAgentOption): boolean {
    // Chrome 90+ started pegging the OS versions to 10.15.7
    if (
      agentOption.operatingSystemCleanName === 'mac-os' &&
      Number(agentOption.browserVersion.major) > 90 &&
      agentOption.operatingSystemVersion.major === '10' &&
      agentOption.operatingSystemVersion.minor === '15' &&
      agentOption.operatingSystemVersion.patch === '7'
    ) {
      return false;
    }

    // windows 11 never shows up in the os version (shows as 10)
    if (
      agentOption.operatingSystemCleanName === 'windows' &&
      agentOption.operatingSystemVersion.major === '10'
    ) {
      return false;
    }
    return true;
  }

  private static replaceOperatingSystem(
    userAgent: IUserAgentOption,
    dataUserAgentOptions: UserAgent[],
  ): void {
    const browserId = createBrowserId(userAgent);
    const realOperatingSystem = dataUserAgentOptions.find(
      x =>
        x.browserId === browserId &&
        cleanName(x.operatingSystemName) === userAgent.operatingSystemCleanName &&
        isLeftVersionGreater(x.operatingSystemVersion, userAgent.operatingSystemVersion),
    );
    if (realOperatingSystem) {
      userAgent.operatingSystemVersion = { ...realOperatingSystem.operatingSystemVersion };
      userAgent.uaClientHintsPlatformVersion = this.pickPlatformVersion(realOperatingSystem);
      this.chooseOsPatchValue(userAgent);
    }
  }

  // TODO: we need a way to pick good randomized values for these. We're tacking onto the "true" os value.
  //    We could collect valid values as part of data generation...
  private static chooseOsPatchValue(userAgent: IUserAgentOption): void {
    userAgent.operatingSystemVersion.patch = '1';
  }
}

/**
 * Negative when a is older, positive when newer. A macOS entry without a minor version stands for all of them.
 */
function compareOsVersions(a: IVersion, b: IVersion, isMac: boolean): number {
  for (const key of ['major', 'minor'] as const) {
    if (isMac && (a[key] === undefined || b[key] === undefined)) return 0;
    const difference = Number(a[key] ?? 0) - Number(b[key] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

function isLeftVersionGreater(a: IVersion, b: IVersion): boolean {
  for (const key of ['major', 'minor', 'patch', 'build'] as const) {
    const aValue = Number(a[key] ?? 0);
    const bValue = Number(b[key] ?? 0);
    if (aValue > bValue) return true;
    if (aValue < bValue) return false;
  }

  return false;
}

const cleanCache: { [name: string]: string } = {};
function cleanName(name: string): string {
  cleanCache[name] ??= name.toLowerCase().replace(/[^a-z]+/, '-');
  return cleanCache[name];
}

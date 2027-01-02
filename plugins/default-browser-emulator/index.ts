import IUnblockedPlugin, {
  UnblockedPluginClassDecorator,
} from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import IDeviceProfile from '@stag-org/unblocked-specification/plugin/IDeviceProfile';
import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import IUserAgentOption from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import IHttpResourceLoadDetails from '@stag-org/unblocked-specification/agent/net/IHttpResourceLoadDetails';
import IDnsSettings from '@stag-org/unblocked-specification/agent/net/IDnsSettings';
import ITcpSettings from '@stag-org/unblocked-specification/agent/net/ITcpSettings';
import ITlsSettings from '@stag-org/unblocked-specification/agent/net/ITlsSettings';
import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
import { IWorker } from '@stag-org/unblocked-specification/agent/browser/IWorker';
import IHttp2ConnectSettings from '@stag-org/unblocked-specification/agent/net/IHttp2ConnectSettings';
import IHttpSocketAgent from '@stag-org/unblocked-specification/agent/net/IHttpSocketAgent';
import IBrowserUserConfig from '@stag-org/unblocked-specification/agent/browser/IBrowserUserConfig';
import IBrowser from '@stag-org/unblocked-specification/agent/browser/IBrowser';
import Log from '@stag-org/commons/lib/Logger';
import { IFrame } from '@stag-org/unblocked-specification/agent/browser/IFrame';
import {
  isUpstreamProxyConnectError,
  IUpstreamProxyExitError,
  IUpstreamProxyExitFailureReason,
  UpstreamProxyErrorCode,
} from '@stag-org/unblocked-specification/agent/net/UpstreamProxyErrors';
import Viewports from './lib/Viewports';
import BrowserEngine from './lib/BrowserEngine';
import setWorkerDomOverrides from './lib/setWorkerDomOverrides';
import setPageDomOverrides from './lib/setPageDomOverrides';
import setUserAgent from './lib/helpers/setUserAgent';
import setScreensize from './lib/helpers/setScreensize';
import setTimezone from './lib/helpers/setTimezone';
import setLocale from './lib/helpers/setLocale';
import setActiveAndFocused from './lib/helpers/setActiveAndFocused';
import setNativeDeviceOverrides, {
  canDevtoolsOverrideNetworkState,
  INativeDeviceOverrides,
} from './lib/helpers/setNativeDeviceOverrides';
import setScrollbars from './lib/helpers/setScrollbars';
import selectUserAgentOption from './lib/helpers/selectUserAgentOption';
import modifyHeaders from './lib/helpers/modifyHeaders';
import configureSessionDns from './lib/helpers/configureSessionDns';
import configureSessionTcp from './lib/helpers/configureSessionTcp';
import configureSessionTls from './lib/helpers/configureSessionTls';
import DataLoader from './lib/DataLoader';
import IBrowserData from './interfaces/IBrowserData';
import selectBrowserEngineOption from './lib/helpers/selectBrowserEngineOption';
import setGeolocation from './lib/helpers/setGeolocation';
import { configureBrowserLaunchArgs } from './lib/helpers/configureBrowserLaunchArgs';
import configureFontSet from './lib/helpers/configureFontSet';
import loadDomOverrides from './lib/loadDomOverrides';
import DomOverridesBuilder from './lib/DomOverridesBuilder';
import configureDeviceProfile, {
  dropDeviceOfOtherSystem,
} from './lib/helpers/configureDeviceProfile';
import { IDeviceHardware } from './lib/Devices';
import configureHttp2Session from './lib/helpers/configureHttp2Session';
import lookupPublicIp from './lib/helpers/lookupPublicIp';
import IUserAgentData from './interfaces/IUserAgentData';
import buildUserAgentData from './lib/helpers/buildUserAgentData';
import UserAgentOptions from './lib/UserAgentOptions';
import BrowserEngineOptions from './lib/BrowserEngineOptions';
import {
  getDefaultGeoIpResolver,
  IGeoIpLocation,
  IGeoIpResolver,
  isValidTimezoneId,
} from './lib/GeoIp';
import { geolocationNear, pickLocaleForCountry } from './lib/helpers/localeAndGeolocationFromIp';
import {
  getHostOperatingSystem,
  hostUserAgentData,
  hostUserAgentOption,
  isNativeEmulation,
} from './lib/helpers/nativeEmulation';
import setNativeUserAgent, { recordNativeViewport } from './lib/helpers/setNativeUserAgent';

import { name } from './package.json';
import IBrowserEmulatorConfig, { InjectedScript } from './interfaces/IBrowserEmulatorConfig';
import IResolvedEmulationProfile, { assertResolvedProfile } from './lib/IResolvedEmulationProfile';

// Configuration to rotate out the default browser id. Used for testing different browsers via cli
const defaultBrowserId = process.env.ULX_DEFAULT_BROWSER_ID;

const dataLoader = new DataLoader();
const browserEngineOptions = new BrowserEngineOptions(dataLoader, defaultBrowserId);
const userAgentOptions = new UserAgentOptions(dataLoader, browserEngineOptions);

export const defaultBrowserEngine = browserEngineOptions.default;
export { MmdbGeoIpResolver } from './lib/GeoIp';
export type { IGeoIpResolver, IGeoIpLocation } from './lib/GeoIp';

const { log } = Log(module);

export interface IEmulatorOptions {
  userAgentSelector?: string;
}

let hasWarnedAboutProxyIp = false;
// when a service could not look up the host's own public IP, don't hold up every new session retrying it
const hostPublicIpLookupsByService = new Map<
  string | undefined,
  { failedAt?: number; succeededAt?: number }
>();
const hostPublicIpRetryDelayMs = 5 * 60e3;

const allEnabled = Object.values(InjectedScript).reduce((acc, value) => {
  return { ...acc, [value]: true };
}, {} as IBrowserEmulatorConfig);

export const defaultConfig = {
  ...allEnabled,
  [InjectedScript.DOCUMENT_PROTOTYPE_COOKIE]: false,
  [InjectedScript.JSON_STRINGIFY]: false,
  [InjectedScript.CONSOLE]: false,
};

@UnblockedPluginClassDecorator
export default class DefaultBrowserEmulator<T = IEmulatorOptions> implements IUnblockedPlugin<T> {
  public static id = name;
  // Should the system attempt to manipulate tcp settings to match the emulated OS. NOTE that this can affect tcp performance.
  public static enableTcpEmulation = false;
  /**
   * Finds the location of the IP address that websites see for a session: the upstream proxy's exit
   * IP, or the host's public IP when there is no proxy. A session that was not given a `timezoneId`
   * gets the timezone of that location instead of the host's timezone.
   *
   * Left undefined, it becomes local MaxMind-format databases at the paths in the ULX_GEOIP_DB (city,
   * eg GeoLite2 City) and ULX_GEOIP_ASN_DB (networks, eg GeoLite2 ASN) environment variables when the
   * first session needs it, or null when neither is set. Assign your own resolver to use another
   * source, or null to always use the host's timezone.
   *
   * The same resolver checks a proxy's exit for `upstreamProxyExitCheck`.
   */
  public static geoIpResolver: IGeoIpResolver | null | undefined;
  // How long a session waits for its public IP and location before it uses the host's timezone.
  public static geoIpLookupTimeoutMs = 5e3;
  /**
   * Default for sessions that don't set `localeFromIp`: when a session has no locale, use a language of
   * the country its IP address is in. Off by default, because websites then answer in that language.
   */
  public static localeFromIp = false;
  /**
   * Default for sessions that don't set `geolocationFromIp`: when a session has no geolocation, emulate
   * a position near its IP address's location (the permission is not granted).
   */
  public static geolocationFromIp = false;
  public readonly logger: IBoundLog;
  public readonly emulationProfile: IResolvedEmulationProfile<T>;
  #sessionPublicIp?: Promise<string>;
  #sessionLocation?: Promise<IGeoIpLocation | null>;
  public readonly config: IBrowserEmulatorConfig;
  /** Native mode (#45): the host's own machine and Chrome, no device emulation. */
  public readonly isNative: boolean;

  public get userAgentString(): string {
    return this.emulationProfile.userAgentOption.string;
  }

  public get browserEngine(): IBrowserEngine {
    return this.emulationProfile.browserEngine;
  }

  public get deviceProfile(): IDeviceProfile {
    return this.emulationProfile.deviceProfile;
  }

  protected get domOverridesBuilder(): DomOverridesBuilder {
    // native mode: no emulator script, only what the caller or another plugin adds (eg, the WebRTC IP mask)
    if (this.isNative) this.#domOverridesBuilder ??= new DomOverridesBuilder(this.config);
    this.#domOverridesBuilder ??= loadDomOverrides(
      this.config,
      this.emulationProfile,
      this.data,
      this.userAgentData,
    );
    return this.#domOverridesBuilder;
  }

  // the values Chrome sets itself (#46), each switched off with its injected-script config key
  protected get nativeOverrides(): INativeDeviceOverrides {
    const { deviceProfile } = this.emulationProfile;
    const cores = this.config[InjectedScript.NAVIGATOR_HARDWARE_CONCURRENCY];
    return {
      hardwareConcurrency:
        typeof cores === 'object'
          ? cores.concurrency
          : cores
            ? deviceProfile?.hardwareConcurrency
            : undefined,
      rtt:
        this.config[InjectedScript.NAVIGATOR] &&
        canDevtoolsOverrideNetworkState(this.emulationProfile)
          ? deviceProfile?.rtt
          : undefined,
    };
  }

  protected readonly data: IBrowserData;
  // null when the emulator data has no navigator.userAgentData
  private readonly userAgentData: IUserAgentData | null;
  // the cores, memory and screen picked from the device catalog
  // not set in native mode
  private readonly deviceHardware?: IDeviceHardware;

  #domOverridesBuilder?: DomOverridesBuilder;
  // The timezone this emulator filled in (the host's, or the public IP's), as opposed to one that
  // came from the caller or a restored user profile.
  #defaultedTimezoneId?: string;
  // The locale this emulator filled in (the data's default, or one for the public IP's country).
  #defaultedLocale?: string;
  // Set when the geolocation came from the public IP, which must not grant the permission.
  #isGeolocationFromIp = false;
  // native mode: whether the caller set a viewport (else Chrome's own window is left alone)
  #hasCallerViewport = false;

  constructor(emulationProfile: IEmulationProfile<T>, config?: IBrowserEmulatorConfig) {
    this.config = config ?? defaultConfig;
    this.logger = emulationProfile.logger ?? log.createChild(module);
    emulationProfile.deviceProfile ??= {};
    emulationProfile.options ??= {};
    if (!emulationProfile.browserEngine || !emulationProfile.userAgentOption) {
      if (
        !DefaultBrowserEmulator.shouldActivate(
          emulationProfile as IEmulationProfile<IEmulatorOptions>,
        )
      )
        throw new Error('Unable to resolve a supported browser profile');
    }
    assertResolvedProfile(emulationProfile);
    this.emulationProfile = emulationProfile;
    this.isNative = isNativeEmulation(emulationProfile);
    if (this.isNative) {
      // Only the network layer uses the data: header order, HTTP/2 settings. Chrome sends them the same way on
      // every operating system, so a Linux host uses the Windows data of its Chrome version.
      const dataOption = nativeDataUserAgentOption(emulationProfile.userAgentOption);
      this.data = dataLoader.as(dataOption) as any;
      this.userAgentData = hostUserAgentData(
        emulationProfile.browserEngine,
        buildUserAgentData(dataOption, this.data)?.brands ?? [],
      );
      return;
    }
    this.data = dataLoader.as(emulationProfile.userAgentOption) as any;
    this.userAgentData = this.getUserAgentData();
    // set default device profile options
    this.deviceHardware = configureDeviceProfile(this.deviceProfile, {
      userAgentOption: emulationProfile.userAgentOption,
      architecture: this.userAgentData?.architecture,
      logger: this.logger,
    });
  }

  configure(emulationProfile: IEmulationProfile<T>): void {
    assertResolvedProfile(emulationProfile);
    if (this.isNative) {
      // Chrome's own platform, locale, window and screen. The timezone starts as the host's (Chrome's own) and
      // becomes the public IP's when a GeoIP resolver is configured, as for an emulated session.
      if (!emulationProfile.timezoneId) {
        emulationProfile.timezoneId = Intl.DateTimeFormat().resolvedOptions().timeZone;
        this.#defaultedTimezoneId = emulationProfile.timezoneId;
      }
      this.#hasCallerViewport = !!emulationProfile.viewport;
      this.deviceProfile.viewport = emulationProfile.viewport;
      const { displayMode, showChrome } = emulationProfile.options;
      emulationProfile.browserEngine.isHeaded =
        displayMode !== undefined ? displayMode !== 'headless' : showChrome;
      return;
    }
    emulationProfile.windowNavigatorPlatform ??=
      this.data.windowNavigator.navigator.platform._$value;
    if (!emulationProfile.locale) {
      emulationProfile.locale = this.data.browserConfig.defaultLocale;
      this.#defaultedLocale = emulationProfile.locale;
    }
    if (Viewports.isLegacyDefault(emulationProfile.viewport)) {
      // restored from a user profile saved before sessions had a screen per device
      this.logger.info('DeviceProfile.replacedLegacyViewport', {
        deviceId: this.deviceProfile.deviceId,
      });
      emulationProfile.viewport = undefined;
    }
    emulationProfile.viewport ??= Viewports.getDefault(
      this.deviceHardware?.screen,
      this.data.windowFraming,
    );
    this.deviceProfile.viewport = emulationProfile.viewport;
    if (!emulationProfile.timezoneId) {
      // Start with the host's timezone. If a geoIpResolver is configured, onHttpAgentInitialized
      // replaces it with the timezone of the session's public IP before the first page opens.
      emulationProfile.timezoneId = Intl.DateTimeFormat().resolvedOptions().timeZone;
      this.#defaultedTimezoneId = emulationProfile.timezoneId;
    }

    if (emulationProfile.upstreamProxyUrl && !emulationProfile.upstreamProxyIpMask) {
      if (!hasWarnedAboutProxyIp) {
        hasWarnedAboutProxyIp = true;
        console.warn(
          "You're using an upstreamProxyUrl without a Proxy IP Mask. This can expose the public IP of your host machine via WebRTC leaks in Chrome. To resolve, you can use the upstreamProxyIpMask feature.",
        );
      }
    }

    const { displayMode, showChrome } = emulationProfile.options;
    emulationProfile.browserEngine.isHeaded =
      displayMode !== undefined ? displayMode !== 'headless' : showChrome;
  }

  public onDnsConfiguration(settings: IDnsSettings): void {
    configureSessionDns(this.emulationProfile, settings);
  }

  public onTcpConfiguration(settings: ITcpSettings): void {
    if (DefaultBrowserEmulator.enableTcpEmulation) {
      configureSessionTcp(this.emulationProfile, settings);
    }
  }

  public onTlsConfiguration(settings: ITlsSettings): void {
    configureSessionTls(this.emulationProfile, settings);
  }

  public beforeHttpRequest(resource: IHttpResourceLoadDetails): void {
    modifyHeaders(this.emulationProfile, this.data, this.userAgentData, resource);
  }

  public async onHttpAgentInitialized(agent: IHttpSocketAgent): Promise<void> {
    const profile = this.emulationProfile;
    // `webrtc: false` turns the script off, and the caller's own arguments replace the looked-up ones
    const webRtcConfig = this.config[InjectedScript.WEBRTC];
    if (profile.upstreamProxyIpMask && profile.upstreamProxyUrl) {
      // a copy: the caller can use one object for many sessions, which each have their own IPs
      const upstreamProxyIpMask = { ...profile.upstreamProxyIpMask };
      profile.upstreamProxyIpMask = upstreamProxyIpMask;
      upstreamProxyIpMask.publicIp ??= await lookupHostPublicIp(
        upstreamProxyIpMask.ipLookupService,
      );
      upstreamProxyIpMask.proxyIp ??= await lookupPublicIp(
        upstreamProxyIpMask.ipLookupService,
        agent,
        profile.upstreamProxyUrl,
      );
      if (upstreamProxyIpMask.proxyIp === upstreamProxyIpMask.publicIp) {
        // the exit check still runs first: when it fails, its error says more
        await this.checkUpstreamProxyExit(agent);
        throw new UpstreamProxyExitError(
          'host-ip',
          `The proxy exits from this host's own public IP (${upstreamProxyIpMask.proxyIp}), so upstreamProxyIpMask can't hide it. Check upstreamProxyUrl and upstreamProxyIpMask.`,
          upstreamProxyIpMask.proxyIp,
        );
      }
      this.logger.info('PublicIp Lookup', {
        ...upstreamProxyIpMask,
      });
    }

    await this.checkUpstreamProxyExit(agent);
    await this.applyPublicIpLocation(agent);

    // last: this builds the page scripts, which hold the speech voices of the locale set above
    if (webRtcConfig && typeof webRtcConfig === 'object') {
      this.domOverridesBuilder.add(InjectedScript.WEBRTC, webRtcConfig);
    } else if (webRtcConfig !== false && profile.upstreamProxyIpMask && profile.upstreamProxyUrl) {
      this.domOverridesBuilder.add(InjectedScript.WEBRTC, {
        localIp: profile.upstreamProxyIpMask.publicIp,
        proxyIp: profile.upstreamProxyIpMask.proxyIp,
      });
    }
  }

  public onHttp2SessionConnect(
    request: IHttpResourceLoadDetails,
    settings: IHttp2ConnectSettings,
  ): void {
    configureHttp2Session(this.emulationProfile, this.data, request, settings);
  }

  public onNewBrowser(browser: IBrowser, options: IBrowserUserConfig): void {
    configureBrowserLaunchArgs(browser.engine, options);
    if (!this.isNative) configureFontSet(browser.engine, this.emulationProfile, this.data);
  }

  public addDomOverride(
    runOn: 'page' | 'worker',
    script: string,
    args: Record<string, any> & { callbackName?: string },
    callback?: (data: string, frame: IFrame) => any,
  ): boolean {
    if (runOn === 'page') {
      this.domOverridesBuilder.addPageScript(script, args, callback);
    } else {
      if (callback) {
        throw new Error("Sorry, we can't add a callback function to a Worker environment.");
      }
      this.domOverridesBuilder.addWorkerScript(script, args);
    }
    return true;
  }

  public onClose(): void {
    this.#domOverridesBuilder?.cleanup();
    this.#domOverridesBuilder = undefined;
  }

  public onNewPage(page: IPage): Promise<any> {
    // Don't await here! we want to queue all these up to run before the debugger resumes
    const devtools = page.devtoolsSession;
    const emulationProfile = this.emulationProfile;
    if (this.isNative) {
      return Promise.all([
        setNativeUserAgent(emulationProfile, devtools, this.userAgentData),
        setTimezone(emulationProfile, devtools),
        setLocale(emulationProfile, devtools),
        // only a window the caller asked for; else Chrome's own, recorded for the session's records
        this.#hasCallerViewport
          ? setScreensize(emulationProfile, page, devtools)
          : recordNativeViewport(emulationProfile, page),
        setActiveAndFocused(emulationProfile, devtools),
        // only scripts the caller or another plugin added (eg, the WebRTC IP mask)
        setPageDomOverrides(this.domOverridesBuilder, this.data, page),
        setGeolocation(emulationProfile, page, { grantPermission: !this.#isGeolocationFromIp }),
      ]);
    }
    return Promise.all([
      setUserAgent(emulationProfile, devtools, this.userAgentData),
      setTimezone(emulationProfile, devtools),
      setLocale(emulationProfile, devtools),
      setScreensize(emulationProfile, page, devtools),
      setActiveAndFocused(emulationProfile, devtools),
      setNativeDeviceOverrides(devtools, this.nativeOverrides),
      setScrollbars(emulationProfile, devtools),
      setPageDomOverrides(this.domOverridesBuilder, this.data, page),
      setGeolocation(emulationProfile, page, { grantPermission: !this.#isGeolocationFromIp }),
    ]);
  }

  public onNewFrameProcess(frame: IFrame): Promise<any> {
    // Don't await here! we want to queue all these up to run before the debugger resumes
    const devtools = frame.devtoolsSession;
    const emulationProfile = this.emulationProfile;
    if (this.isNative) {
      return Promise.all([
        setNativeUserAgent(emulationProfile, devtools, this.userAgentData),
        setTimezone(emulationProfile, devtools),
        setLocale(emulationProfile, devtools),
        setPageDomOverrides(this.domOverridesBuilder, this.data, frame.page, frame.devtoolsSession),
        setGeolocation(emulationProfile, frame, { grantPermission: !this.#isGeolocationFromIp }),
      ]);
    }
    return Promise.all([
      setUserAgent(emulationProfile, devtools, this.userAgentData),
      setTimezone(emulationProfile, devtools),
      setLocale(emulationProfile, devtools),
      setNativeDeviceOverrides(devtools, this.nativeOverrides),
      setScrollbars(emulationProfile, devtools),
      setPageDomOverrides(this.domOverridesBuilder, this.data, frame.page, frame.devtoolsSession),
      setGeolocation(emulationProfile, frame, { grantPermission: !this.#isGeolocationFromIp }),
    ]);
  }

  public onNewWorker(worker: IWorker): Promise<any> {
    const devtools = worker.devtoolsSession;
    if (this.isNative) {
      return Promise.all([
        setNativeUserAgent(this.emulationProfile, devtools, this.userAgentData),
        setWorkerDomOverrides(this.domOverridesBuilder, this.data, worker),
      ]);
    }
    return Promise.all([
      setUserAgent(this.emulationProfile, devtools, this.userAgentData),
      setNativeDeviceOverrides(devtools, {
        ...this.nativeOverrides,
        // a dedicated worker answers "Not supported" and takes its page's network state
        rtt: worker.type === 'worker' ? undefined : this.nativeOverrides.rtt,
      }),
      setWorkerDomOverrides(this.domOverridesBuilder, this.data, worker),
    ]);
  }

  /**
   * Fails the session before its first page when the upstream proxy exits somewhere other than the
   * caller expects (`upstreamProxyExitCheck`). The error is coded ERR_UPSTREAM_PROXY_EXIT, or
   * ERR_UPSTREAM_PROXY_CONNECT when the proxy itself could not be used.
   */
  protected async checkUpstreamProxyExit(agent: IHttpSocketAgent): Promise<void> {
    const profile = this.emulationProfile;
    const check = profile.upstreamProxyExitCheck;
    if (!profile.upstreamProxyUrl || !(check?.countryCode || check?.rejectHostingNetwork)) return;

    if (DefaultBrowserEmulator.geoIpResolver === undefined) {
      DefaultBrowserEmulator.geoIpResolver = getDefaultGeoIpResolver();
    }
    const resolver = DefaultBrowserEmulator.geoIpResolver;
    if (!resolver) {
      throw new Error(
        'upstreamProxyExitCheck needs an IP database: set ULX_GEOIP_DB (countries) and ULX_GEOIP_ASN_DB (networks), or assign DefaultBrowserEmulator.geoIpResolver.',
      );
    }

    // set as soon as it is known, for the error when the location lookup fails
    let foundExitIp: string | undefined;
    let lookup: { exitIp: string; location: IGeoIpLocation | null };
    try {
      lookup = await withTimeout(async signal => {
        foundExitIp = await this.lookupSessionPublicIp(agent, signal);
        const ipLocation = await this.lookupSessionLocation(foundExitIp, resolver);
        return { exitIp: foundExitIp, location: ipLocation };
      }, DefaultBrowserEmulator.geoIpLookupTimeoutMs);
    } catch (error) {
      if (isUpstreamProxyConnectError(error)) throw error;
      throw new UpstreamProxyExitError(
        'lookup-failed',
        `The proxy's exit IP could not be looked up (${(error as Error).message})`,
        foundExitIp,
      );
    }
    const { exitIp, location } = lookup;

    const exitDetails = {
      exitIp,
      exitCountryCode: location?.countryCode,
      exitAsn: location?.asn,
      exitAsOrganization: location?.asOrganization,
    };
    if (check.countryCode) {
      if (!location?.countryCode) {
        throw new UpstreamProxyExitError(
          'lookup-failed',
          `No country is known for the proxy's exit IP (${exitIp})`,
          exitIp,
          exitDetails,
        );
      }
      if (location.countryCode.toUpperCase() !== check.countryCode.toUpperCase()) {
        throw new UpstreamProxyExitError(
          'country-mismatch',
          `The proxy exits in ${location.countryCode}, not ${check.countryCode.toUpperCase()} (exit IP ${exitIp})`,
          exitIp,
          exitDetails,
        );
      }
    }
    if (check.rejectHostingNetwork) {
      if (location?.isHostingNetwork === undefined) {
        this.logger.warn(
          "UpstreamProxyExitCheck: the network of the proxy's exit IP is unknown, so it was not checked. Set ULX_GEOIP_ASN_DB to check it.",
          { exitIp },
        );
      } else if (location.isHostingNetwork) {
        throw new UpstreamProxyExitError(
          'hosting-network',
          `The proxy exits from a hosting network (${[`AS${location.asn ?? '?'}`, location.asOrganization].filter(Boolean).join(' ')}, exit IP ${exitIp})`,
          exitIp,
          exitDetails,
        );
      }
    }
    this.logger.info('UpstreamProxyExitCheck passed', exitDetails);
  }

  /**
   * Websites compare what the browser says about itself with the location of the IP address they see.
   * Fill in what the caller didn't choose from that location: always the timezone, and the locale and
   * geolocation when `localeFromIp` and `geolocationFromIp` ask for them. This must never fail a
   * session: any problem leaves the defaults (the host's timezone, the data's locale) in place.
   */
  protected async applyPublicIpLocation(agent: IHttpSocketAgent): Promise<void> {
    const profile = this.emulationProfile;
    if (DefaultBrowserEmulator.geoIpResolver === undefined) {
      DefaultBrowserEmulator.geoIpResolver = getDefaultGeoIpResolver();
    }
    const resolver = DefaultBrowserEmulator.geoIpResolver;
    const wantsTimezone = this.isTimezoneDefaulted();
    const wantsLocale = this.isLocaleFromIpEnabled() && this.isLocaleDefaulted();
    const wantsGeolocation = this.isGeolocationFromIpEnabled() && !profile.geolocation;
    if (!resolver || !(wantsTimezone || wantsLocale || wantsGeolocation)) return;

    const ipLookupService = profile.upstreamProxyIpMask?.ipLookupService;
    const startedAt = Date.now();
    // set as soon as it is known, for the warning when the location lookup fails
    let foundPublicIp: string | undefined;
    let lookup: { publicIp: string; location: IGeoIpLocation | null };
    try {
      lookup = await withTimeout(async signal => {
        foundPublicIp = await this.lookupSessionPublicIp(agent, signal);
        const ipLocation = await this.lookupSessionLocation(foundPublicIp, resolver);
        return { publicIp: foundPublicIp, location: ipLocation };
      }, DefaultBrowserEmulator.geoIpLookupTimeoutMs);
    } catch (error) {
      const publicIp = foundPublicIp;
      // If the host's own IP can't be looked up (or the lookup hangs), don't make each of the next
      // sessions wait for it as well.
      if (!publicIp && !profile.upstreamProxyUrl && !isHostPublicIpLookupPaused(ipLookupService)) {
        pauseHostPublicIpLookup(ipLookupService, startedAt);
      }
      this.logger.warn(
        wantsTimezone
          ? 'Could not find a timezone for the public IP of this session. Using the host timezone.'
          : 'Could not find the location of the public IP of this session. Using the defaults.',
        { publicIp, timezoneId: profile.timezoneId, locale: profile.locale, error },
      );
      return;
    }

    const { publicIp, location } = lookup;
    if (wantsTimezone) this.setTimezoneFromLocation(publicIp, location);
    if (wantsLocale) this.setLocaleFromLocation(publicIp, location);
    if (wantsGeolocation) this.setGeolocationFromLocation(publicIp, location);
  }

  protected setTimezoneFromLocation(publicIp: string, location: IGeoIpLocation | null): void {
    const timezoneId = location?.timezoneId;
    // the caller may have configured a timezone while the lookup was in progress
    if (!this.isTimezoneDefaulted()) return;
    if (!isValidTimezoneId(timezoneId)) {
      this.logger.warn(
        'Could not find a timezone for the public IP of this session. Using the host timezone.',
        {
          publicIp,
          timezoneId: this.emulationProfile.timezoneId,
          error: timezoneId
            ? `The location of this IP has an unknown timezone (${timezoneId})`
            : 'No timezone is known for this IP',
        },
      );
      return;
    }
    this.emulationProfile.timezoneId = timezoneId;
    this.#defaultedTimezoneId = timezoneId;
    this.logger.info('Timezone set from public IP', { publicIp, timezoneId });
  }

  protected setLocaleFromLocation(publicIp: string, location: IGeoIpLocation | null): void {
    if (!this.isLocaleDefaulted()) return;
    const countryCode = location?.countryCode;
    const locale = pickLocaleForCountry(countryCode);
    if (!locale) {
      this.logger.warn(
        'Could not find a language for the public IP of this session. Using the default locale.',
        { publicIp, countryCode, locale: this.emulationProfile.locale },
      );
      return;
    }
    this.emulationProfile.locale = locale;
    this.#defaultedLocale = locale;
    this.logger.info('Locale set from public IP', { publicIp, countryCode, locale });
  }

  protected setGeolocationFromLocation(publicIp: string, location: IGeoIpLocation | null): void {
    if (this.emulationProfile.geolocation) return;
    const geolocation = geolocationNear(location);
    if (!geolocation) {
      this.logger.warn('Could not find a position for the public IP of this session.', {
        publicIp,
      });
      return;
    }
    this.emulationProfile.geolocation = geolocation;
    this.emulationProfile.isGeolocationInferred = true;
    this.#isGeolocationFromIp = true;
    this.logger.info('Geolocation set from public IP', { publicIp, geolocation });
  }

  protected getUserAgentData(): IUserAgentData | null {
    const userAgentData = buildUserAgentData(this.emulationProfile.userAgentOption, this.data);
    const userAgentOption = this.emulationProfile.userAgentOption;
    if (
      userAgentData &&
      userAgentOption.uaClientHintsPlatformVersion !== userAgentData.platformVersion
    ) {
      // keep the option (saved with user profiles) in step with what the session reports. A copy, because
      // parsed options are cached and shared.
      this.emulationProfile.userAgentOption = {
        ...userAgentOption,
        uaClientHintsPlatformVersion: userAgentData.platformVersion,
      };
    }
    return userAgentData;
  }

  private isLocaleDefaulted(): boolean {
    const { locale } = this.emulationProfile;
    // native mode starts without one: Chrome's own
    return !locale || locale === this.#defaultedLocale;
  }

  private isLocaleFromIpEnabled(): boolean {
    return this.emulationProfile.localeFromIp ?? DefaultBrowserEmulator.localeFromIp;
  }

  private isGeolocationFromIpEnabled(): boolean {
    return this.emulationProfile.geolocationFromIp ?? DefaultBrowserEmulator.geolocationFromIp;
  }

  private isTimezoneDefaulted(): boolean {
    return (
      !!this.#defaultedTimezoneId && this.emulationProfile.timezoneId === this.#defaultedTimezoneId
    );
  }

  private lookupSessionLocation(
    publicIp: string,
    resolver: IGeoIpResolver,
  ): Promise<IGeoIpLocation | null> {
    // the exit check, timezone, locale and geolocation all need it: look it up once per session
    this.#sessionLocation ??= Promise.resolve(resolver.lookup(publicIp));
    return this.#sessionLocation;
  }

  private lookupSessionPublicIp(agent: IHttpSocketAgent, signal: AbortSignal): Promise<string> {
    // the exit check and the timezone both need it: look it up once per session
    this.#sessionPublicIp ??= this.lookupSessionPublicIpUncached(agent, signal);
    return this.#sessionPublicIp;
  }

  private async lookupSessionPublicIpUncached(
    agent: IHttpSocketAgent,
    signal: AbortSignal,
  ): Promise<string> {
    const { upstreamProxyUrl, upstreamProxyIpMask } = this.emulationProfile;
    const ipLookupService = upstreamProxyIpMask?.ipLookupService;

    if (upstreamProxyUrl) {
      const proxyIp =
        upstreamProxyIpMask?.proxyIp ??
        (await lookupPublicIp(ipLookupService, agent, upstreamProxyUrl, signal));
      const ip = proxyIp?.trim();
      if (!ip) throw new Error("The upstream proxy's exit IP could not be found");
      return ip;
    }

    if (upstreamProxyIpMask?.publicIp) return upstreamProxyIpMask.publicIp.trim();

    if (isHostPublicIpLookupPaused(ipLookupService)) {
      throw new Error('The public IP of this host could not be looked up. Not retrying yet.');
    }
    // cached by lookupPublicIp after the first success
    const hostIp = (await lookupHostPublicIp(ipLookupService, signal))?.trim();
    if (!hostIp) throw new Error('The public IP of this host could not be found');
    return hostIp;
  }

  public static shouldActivate(emulationProfile: IEmulationProfile<IEmulatorOptions>): boolean {
    if (isNativeEmulation(emulationProfile)) {
      // The Chrome the selector (or a restored user profile) names; the machine is always this one
      try {
        emulationProfile.browserEngine ??= emulationProfile.userAgentOption
          ? DefaultBrowserEmulator.getBrowserEngine(emulationProfile.userAgentOption)
          : DefaultBrowserEmulator.selectBrowserMeta(
              emulationProfile.customEmulatorConfig?.userAgentSelector,
            ).browserEngine;
        emulationProfile.userAgentOption = hostUserAgentOption(emulationProfile.browserEngine);
        nativeDataUserAgentOption(emulationProfile.userAgentOption);
      } catch (error) {
        emulationProfile.logger?.error('Failed to select a Chrome for native mode.', { error });
        return false;
      }
      return true;
    }
    if (
      emulationProfile.userAgentOption &&
      !userAgentOptions.hasDataSupport(emulationProfile.userAgentOption)
    ) {
      emulationProfile.logger?.info(
        "DefaultBrowserEmulator doesn't have data file for the provided userAgentOption",
        { userAgentOption: emulationProfile.userAgentOption },
      );
      return false;
    }

    // assign a browser engine and user agent option if not provided
    if (!emulationProfile.userAgentOption) {
      const userAgentSelector = emulationProfile.customEmulatorConfig?.userAgentSelector;
      try {
        if (emulationProfile.browserEngine) {
          // the caller's own engine (its executable, user data directory and arguments) is the one to launch
          emulationProfile.userAgentOption = selectUserAgentOptionForEngine(
            emulationProfile.browserEngine,
            userAgentSelector,
            emulationProfile.logger,
          );
        } else {
          const { browserEngine, userAgentOption } =
            DefaultBrowserEmulator.selectBrowserMeta(userAgentSelector);
          emulationProfile.browserEngine = browserEngine;
          emulationProfile.userAgentOption = userAgentOption;
        }
        dropDeviceOfOtherSystem(emulationProfile);
      } catch (e) {
        emulationProfile.logger?.error(
          'Failed to instantiate a default browser engine. Check installed Chrome packages.',
          {
            error: e,
          },
        );
        return false;
      }
    }
    if (emulationProfile.userAgentOption && !emulationProfile.browserEngine) {
      try {
        emulationProfile.browserEngine = DefaultBrowserEmulator.getBrowserEngine(
          emulationProfile.userAgentOption,
        );
      } catch (e) {
        emulationProfile.logger?.error(
          'Failed to get a browser engine for the configured userAgentOption',
          {
            error: e,
            userAgentOption: emulationProfile.userAgentOption,
          },
        );
        return false;
      }
    }
    return true;
  }

  public static selectBrowserMeta(userAgentSelector?: string): {
    browserEngine: IBrowserEngine;
    userAgentOption: IUserAgentOption;
  } {
    const userAgentOption = selectUserAgentOption(userAgentSelector, userAgentOptions);

    const browserEngine = this.getBrowserEngine(userAgentOption);

    return { browserEngine, userAgentOption };
  }

  public static getBrowserEngine(userAgentOption: IUserAgentOption): IBrowserEngine {
    const { browserName, browserVersion } = userAgentOption;
    const browserEngineId = `${browserName}-${browserVersion.major}-${browserVersion.minor}`;
    const browserEngineOption = selectBrowserEngineOption(
      browserEngineId,
      dataLoader.browserEngineOptions,
    );

    if (!browserEngineOption) throw new Error(`Unable to load BrowserEngine (${browserEngineId})`);

    return new BrowserEngine(browserEngineOption);
  }

  public static default(): IBrowserEngine {
    if (!defaultBrowserEngine) {
      throw new Error('No Chrome with emulator data is installed');
    }
    return new BrowserEngine(defaultBrowserEngine);
  }
}

/**
 * A user agent of the engine's own Chrome version, unless the caller selected one.
 */
function selectUserAgentOptionForEngine(
  browserEngine: IBrowserEngine,
  userAgentSelector: string | undefined,
  logger: IBoundLog | undefined,
): IUserAgentOption {
  if (userAgentSelector) return selectUserAgentOption(userAgentSelector, userAgentOptions);
  const { fullVersion } = browserEngine;
  try {
    return selectUserAgentOption(`~ chrome = ${fullVersion.split('.')[0]}`, userAgentOptions);
  } catch (error) {
    logger?.warn(
      'No installed emulator data matches the version of the configured browserEngine. Using the default user agent.',
      { fullVersion, error },
    );
    return selectUserAgentOption(undefined, userAgentOptions);
  }
}

/**
 * The emulator data a native session uses for its network layer: the host operating system's, or Windows' for
 * a Linux host (no Linux data is collected; Chrome's header order and HTTP/2 settings don't depend on it).
 */
function nativeDataUserAgentOption(userAgentOption: IUserAgentOption): IUserAgentOption {
  const host = getHostOperatingSystem();
  let option = userAgentOption;
  if (host.cleanName === 'linux') {
    option = {
      ...userAgentOption,
      operatingSystemCleanName: 'windows',
      operatingSystemVersion: { major: '11', minor: '0' },
    };
  }
  if (!userAgentOptions.hasDataSupport(option)) {
    // BrowserData picks the closest version of the same operating system
    const osName = option.operatingSystemCleanName;
    const browserId = `${option.browserName}-${option.browserVersion.major}-${option.browserVersion.minor}`;
    if (!dataLoader.getBrowserOperatingSystemVersions(browserId, osName)?.length) {
      throw new Error(
        `Native mode needs the emulator data of ${browserId} for ${osName} (header order, HTTP/2 settings), and there is none`,
      );
    }
  }
  return option;
}

class UpstreamProxyExitError extends Error implements IUpstreamProxyExitError {
  override readonly name = 'UpstreamProxyExitError';
  readonly code = UpstreamProxyErrorCode.Exit;
  exitCountryCode?: string;
  exitAsn?: number;
  exitAsOrganization?: string;

  constructor(
    readonly reason: IUpstreamProxyExitFailureReason,
    message: string,
    readonly exitIp?: string,
    details?: Pick<IUpstreamProxyExitError, 'exitCountryCode' | 'exitAsn' | 'exitAsOrganization'>,
  ) {
    super(message);
    if (details?.exitCountryCode) this.exitCountryCode = details.exitCountryCode;
    if (details?.exitAsn) this.exitAsn = details.exitAsn;
    if (details?.exitAsOrganization) this.exitAsOrganization = details.exitAsOrganization;
  }
}

async function lookupHostPublicIp(
  ipLookupService: string | undefined,
  signal?: AbortSignal,
): Promise<string> {
  const ip = await lookupPublicIp(ipLookupService, undefined, undefined, signal);
  hostPublicIpLookupsByService.set(ipLookupService, { succeededAt: Date.now() });
  return ip;
}

function pauseHostPublicIpLookup(ipLookupService: string | undefined, startedAt: number): void {
  const succeededAt = hostPublicIpLookupsByService.get(ipLookupService)?.succeededAt ?? 0;
  // another session got an answer in the meantime, which is cached
  if (succeededAt >= startedAt) return;
  hostPublicIpLookupsByService.set(ipLookupService, { failedAt: Date.now() });
}

function isHostPublicIpLookupPaused(ipLookupService: string | undefined): boolean {
  const failedAt = hostPublicIpLookupsByService.get(ipLookupService)?.failedAt ?? 0;
  return Date.now() - failedAt < hostPublicIpRetryDelayMs;
}

function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const promise = run(controller.signal);
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timed out after ${timeoutMs}ms`));
      controller.abort();
    }, timeoutMs);
  });
  // if the timeout wins, a later failure of the abandoned promise must not go unhandled
  promise.catch(() => null);
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

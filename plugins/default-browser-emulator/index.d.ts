import IUnblockedPlugin from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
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
import { IFrame } from '@stag-org/unblocked-specification/agent/browser/IFrame';
import { INativeDeviceOverrides } from './lib/helpers/setNativeDeviceOverrides';
import IBrowserData from './interfaces/IBrowserData';
import DomOverridesBuilder from './lib/DomOverridesBuilder';
import IUserAgentData from './interfaces/IUserAgentData';
import { IGeoIpLocation, IGeoIpResolver } from './lib/GeoIp';
import IBrowserEmulatorConfig, { InjectedScript } from './interfaces/IBrowserEmulatorConfig';
import IResolvedEmulationProfile from './lib/IResolvedEmulationProfile';
export declare const defaultBrowserEngine: import("@stag-org/unblocked-specification/agent/browser/IBrowserEngineOption").default & {
    version: import("@stag-org/unblocked-specification/plugin/IUserAgentOption").IVersion;
};
export { MmdbGeoIpResolver } from './lib/GeoIp';
export type { IGeoIpResolver, IGeoIpLocation } from './lib/GeoIp';
export interface IEmulatorOptions {
    userAgentSelector?: string;
}
export declare const defaultConfig: {
    [InjectedScript.DOCUMENT_PROTOTYPE_COOKIE]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/Document.prototype.cookie").Args>;
    [InjectedScript.ERROR]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/error").Args>;
    [InjectedScript.MEDIA_CAPABILITIES]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/mediaCapabilities").Args>;
    [InjectedScript.MEDIA_TYPES]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/mediaTypes").Args>;
    [InjectedScript.MEDIA_DEVICES_PROTOTYPE_ENUMERATE_DEVICES]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/MediaDevices.prototype.enumerateDevices").Args>;
    [InjectedScript.NAVIGATOR_DEVICE_MEMORY]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/navigator.deviceMemory").Args>;
    [InjectedScript.NAVIGATOR_HARDWARE_CONCURRENCY]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/navigator.hardwareConcurrency").Args>;
    [InjectedScript.NAVIGATOR]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/navigator").Args>;
    [InjectedScript.NATIVE_FEATURES]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/nativeFeatures").Args>;
    [InjectedScript.POLYFILL_ADD]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/polyfill.add").Args>;
    [InjectedScript.POLYFILL_MODIFY]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/polyfill.modify").Args>;
    [InjectedScript.POLYFILL_REMOVE]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/polyfill.remove").Args>;
    [InjectedScript.POLYFILL_REORDER]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/polyfill.reorder").Args>;
    [InjectedScript.RTC_RTP_SENDER_GETCAPABILITIES]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/RTCRtpSender.getCapabilities").Args>;
    [InjectedScript.SHAREDWORKER_PROTOTYPE]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/SharedWorker.prototype").Args>;
    [InjectedScript.SPEECH_SYNTHESIS_GETVOICES]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/speechSynthesis.getVoices").Args>;
    [InjectedScript.UNHANDLED_ERRORS_AND_REJECTIONS]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/UnhandledErrorsAndRejections").Args>;
    [InjectedScript.WEBGL_RENDERING_CONTEXT_PROTOTYPE_GETPARAMETERS]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/WebGLRenderingContext.prototype.getParameter").Args>;
    [InjectedScript.WEBRTC]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/webrtc").Args>;
    [InjectedScript.WINDOW_SCREEN]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/window.screen").Args>;
    [InjectedScript.WORKER_POLYFILL]: import("./interfaces/IBrowserEmulatorConfig").InjectedScriptConfig<import("./injected-scripts/workerPolyfill").Args>;
    [InjectedScript.JSON_STRINGIFY]: boolean;
    [InjectedScript.CONSOLE]: boolean;
};
export default class DefaultBrowserEmulator<T = IEmulatorOptions> implements IUnblockedPlugin<T> {
    #private;
    static id: string;
    static enableTcpEmulation: boolean;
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
    static geoIpResolver: IGeoIpResolver | null | undefined;
    static geoIpLookupTimeoutMs: number;
    /**
     * Default for sessions that don't set `localeFromIp`: when a session has no locale, use a language of
     * the country its IP address is in. Off by default, because websites then answer in that language.
     */
    static localeFromIp: boolean;
    /**
     * Default for sessions that don't set `geolocationFromIp`: when a session has no geolocation, emulate
     * a position near its IP address's location (the permission is not granted).
     */
    static geolocationFromIp: boolean;
    readonly logger: IBoundLog;
    readonly emulationProfile: IResolvedEmulationProfile<T>;
    readonly config: IBrowserEmulatorConfig;
    /** Native mode (#45): the host's own machine and Chrome, no device emulation. */
    readonly isNative: boolean;
    get userAgentString(): string;
    get browserEngine(): IBrowserEngine;
    get deviceProfile(): IDeviceProfile;
    protected get domOverridesBuilder(): DomOverridesBuilder;
    protected get nativeOverrides(): INativeDeviceOverrides;
    protected readonly data: IBrowserData;
    private readonly userAgentData;
    private readonly deviceHardware?;
    constructor(emulationProfile: IEmulationProfile<T>, config?: IBrowserEmulatorConfig);
    configure(emulationProfile: IEmulationProfile<T>): void;
    onDnsConfiguration(settings: IDnsSettings): void;
    onTcpConfiguration(settings: ITcpSettings): void;
    onTlsConfiguration(settings: ITlsSettings): void;
    beforeHttpRequest(resource: IHttpResourceLoadDetails): void;
    onHttpAgentInitialized(agent: IHttpSocketAgent): Promise<void>;
    onHttp2SessionConnect(request: IHttpResourceLoadDetails, settings: IHttp2ConnectSettings): void;
    onNewBrowser(browser: IBrowser, options: IBrowserUserConfig): void;
    addDomOverride(runOn: 'page' | 'worker', script: string, args: Record<string, any> & {
        callbackName?: string;
    }, callback?: (data: string, frame: IFrame) => any): boolean;
    onClose(): void;
    onNewPage(page: IPage): Promise<any>;
    onNewFrameProcess(frame: IFrame): Promise<any>;
    onNewWorker(worker: IWorker): Promise<any>;
    /**
     * Fails the session before its first page when the upstream proxy exits somewhere other than the
     * caller expects (`upstreamProxyExitCheck`). The error is coded ERR_UPSTREAM_PROXY_EXIT, or
     * ERR_UPSTREAM_PROXY_CONNECT when the proxy itself could not be used.
     */
    protected checkUpstreamProxyExit(agent: IHttpSocketAgent): Promise<void>;
    /**
     * Websites compare what the browser says about itself with the location of the IP address they see.
     * Fill in what the caller didn't choose from that location: always the timezone, and the locale and
     * geolocation when `localeFromIp` and `geolocationFromIp` ask for them. This must never fail a
     * session: any problem leaves the defaults (the host's timezone, the data's locale) in place.
     */
    protected applyPublicIpLocation(agent: IHttpSocketAgent): Promise<void>;
    protected setTimezoneFromLocation(publicIp: string, location: IGeoIpLocation | null): void;
    protected setLocaleFromLocation(publicIp: string, location: IGeoIpLocation | null): void;
    protected setGeolocationFromLocation(publicIp: string, location: IGeoIpLocation | null): void;
    protected getUserAgentData(): IUserAgentData | null;
    private isLocaleDefaulted;
    private isLocaleFromIpEnabled;
    private isGeolocationFromIpEnabled;
    private isTimezoneDefaulted;
    private lookupSessionLocation;
    private lookupSessionPublicIp;
    private lookupSessionPublicIpUncached;
    static shouldActivate(emulationProfile: IEmulationProfile<IEmulatorOptions>): boolean;
    static selectBrowserMeta(userAgentSelector?: string): {
        browserEngine: IBrowserEngine;
        userAgentOption: IUserAgentOption;
    };
    static getBrowserEngine(userAgentOption: IUserAgentOption): IBrowserEngine;
    static default(): IBrowserEngine;
}

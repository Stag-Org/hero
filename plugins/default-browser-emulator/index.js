"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __classPrivateFieldGet = (this && this.__classPrivateFieldGet) || function (receiver, state, kind, f) {
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a getter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot read private member from an object whose class did not declare it");
    return kind === "m" ? f : kind === "a" ? f.call(receiver) : f ? f.value : state.get(receiver);
};
var __classPrivateFieldSet = (this && this.__classPrivateFieldSet) || function (receiver, state, value, kind, f) {
    if (kind === "m") throw new TypeError("Private method is not writable");
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
    return (kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value)), value;
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var _DefaultBrowserEmulator_sessionPublicIp, _DefaultBrowserEmulator_sessionLocation, _DefaultBrowserEmulator_domOverridesBuilder, _DefaultBrowserEmulator_defaultedTimezoneId, _DefaultBrowserEmulator_defaultedLocale, _DefaultBrowserEmulator_isGeolocationFromIp, _DefaultBrowserEmulator_hasCallerViewport;
var DefaultBrowserEmulator_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultConfig = exports.MmdbGeoIpResolver = exports.defaultBrowserEngine = void 0;
const IUnblockedPlugin_1 = require("@stag-org/unblocked-specification/plugin/IUnblockedPlugin");
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const UpstreamProxyErrors_1 = require("@stag-org/unblocked-specification/agent/net/UpstreamProxyErrors");
const Viewports_1 = __importDefault(require("./lib/Viewports"));
const BrowserEngine_1 = __importDefault(require("./lib/BrowserEngine"));
const setWorkerDomOverrides_1 = __importDefault(require("./lib/setWorkerDomOverrides"));
const setPageDomOverrides_1 = __importDefault(require("./lib/setPageDomOverrides"));
const setUserAgent_1 = __importDefault(require("./lib/helpers/setUserAgent"));
const setScreensize_1 = __importDefault(require("./lib/helpers/setScreensize"));
const setTimezone_1 = __importDefault(require("./lib/helpers/setTimezone"));
const setLocale_1 = __importDefault(require("./lib/helpers/setLocale"));
const setActiveAndFocused_1 = __importDefault(require("./lib/helpers/setActiveAndFocused"));
const setNativeDeviceOverrides_1 = __importStar(require("./lib/helpers/setNativeDeviceOverrides"));
const setScrollbars_1 = __importDefault(require("./lib/helpers/setScrollbars"));
const selectUserAgentOption_1 = __importDefault(require("./lib/helpers/selectUserAgentOption"));
const modifyHeaders_1 = __importDefault(require("./lib/helpers/modifyHeaders"));
const configureSessionDns_1 = __importDefault(require("./lib/helpers/configureSessionDns"));
const configureSessionTcp_1 = __importDefault(require("./lib/helpers/configureSessionTcp"));
const configureSessionTls_1 = __importDefault(require("./lib/helpers/configureSessionTls"));
const DataLoader_1 = __importDefault(require("./lib/DataLoader"));
const selectBrowserEngineOption_1 = __importDefault(require("./lib/helpers/selectBrowserEngineOption"));
const setGeolocation_1 = __importDefault(require("./lib/helpers/setGeolocation"));
const configureBrowserLaunchArgs_1 = require("./lib/helpers/configureBrowserLaunchArgs");
const configureFontSet_1 = __importDefault(require("./lib/helpers/configureFontSet"));
const loadDomOverrides_1 = __importDefault(require("./lib/loadDomOverrides"));
const DomOverridesBuilder_1 = __importDefault(require("./lib/DomOverridesBuilder"));
const configureDeviceProfile_1 = __importStar(require("./lib/helpers/configureDeviceProfile"));
const configureHttp2Session_1 = __importDefault(require("./lib/helpers/configureHttp2Session"));
const lookupPublicIp_1 = __importDefault(require("./lib/helpers/lookupPublicIp"));
const buildUserAgentData_1 = __importDefault(require("./lib/helpers/buildUserAgentData"));
const UserAgentOptions_1 = __importDefault(require("./lib/UserAgentOptions"));
const BrowserEngineOptions_1 = __importDefault(require("./lib/BrowserEngineOptions"));
const GeoIp_1 = require("./lib/GeoIp");
const localeAndGeolocationFromIp_1 = require("./lib/helpers/localeAndGeolocationFromIp");
const nativeEmulation_1 = require("./lib/helpers/nativeEmulation");
const setNativeUserAgent_1 = __importStar(require("./lib/helpers/setNativeUserAgent"));
const package_json_1 = require("./package.json");
const IBrowserEmulatorConfig_1 = require("./interfaces/IBrowserEmulatorConfig");
const IResolvedEmulationProfile_1 = require("./lib/IResolvedEmulationProfile");
// Configuration to rotate out the default browser id. Used for testing different browsers via cli
const defaultBrowserId = process.env.ULX_DEFAULT_BROWSER_ID;
const dataLoader = new DataLoader_1.default();
const browserEngineOptions = new BrowserEngineOptions_1.default(dataLoader, defaultBrowserId);
const userAgentOptions = new UserAgentOptions_1.default(dataLoader, browserEngineOptions);
exports.defaultBrowserEngine = browserEngineOptions.default;
var GeoIp_2 = require("./lib/GeoIp");
Object.defineProperty(exports, "MmdbGeoIpResolver", { enumerable: true, get: function () { return GeoIp_2.MmdbGeoIpResolver; } });
const { log } = (0, Logger_1.default)(module);
let hasWarnedAboutProxyIp = false;
// when a service could not look up the host's own public IP, don't hold up every new session retrying it
const hostPublicIpLookupsByService = new Map();
const hostPublicIpRetryDelayMs = 5 * 60e3;
const allEnabled = Object.values(IBrowserEmulatorConfig_1.InjectedScript).reduce((acc, value) => {
    return { ...acc, [value]: true };
}, {});
exports.defaultConfig = {
    ...allEnabled,
    [IBrowserEmulatorConfig_1.InjectedScript.DOCUMENT_PROTOTYPE_COOKIE]: false,
    [IBrowserEmulatorConfig_1.InjectedScript.JSON_STRINGIFY]: false,
    [IBrowserEmulatorConfig_1.InjectedScript.CONSOLE]: false,
};
let DefaultBrowserEmulator = DefaultBrowserEmulator_1 = class DefaultBrowserEmulator {
    get userAgentString() {
        return this.emulationProfile.userAgentOption.string;
    }
    get browserEngine() {
        return this.emulationProfile.browserEngine;
    }
    get deviceProfile() {
        return this.emulationProfile.deviceProfile;
    }
    get domOverridesBuilder() {
        // native mode: no emulator script, only what the caller or another plugin adds (eg, the WebRTC IP mask)
        if (this.isNative)
            __classPrivateFieldGet(this, _DefaultBrowserEmulator_domOverridesBuilder, "f") ?? __classPrivateFieldSet(this, _DefaultBrowserEmulator_domOverridesBuilder, new DomOverridesBuilder_1.default(this.config), "f");
        __classPrivateFieldGet(this, _DefaultBrowserEmulator_domOverridesBuilder, "f") ?? __classPrivateFieldSet(this, _DefaultBrowserEmulator_domOverridesBuilder, (0, loadDomOverrides_1.default)(this.config, this.emulationProfile, this.data, this.userAgentData), "f");
        return __classPrivateFieldGet(this, _DefaultBrowserEmulator_domOverridesBuilder, "f");
    }
    // the values Chrome sets itself (#46), each switched off with its injected-script config key
    get nativeOverrides() {
        const { deviceProfile } = this.emulationProfile;
        const cores = this.config[IBrowserEmulatorConfig_1.InjectedScript.NAVIGATOR_HARDWARE_CONCURRENCY];
        return {
            hardwareConcurrency: typeof cores === 'object'
                ? cores.concurrency
                : cores
                    ? deviceProfile?.hardwareConcurrency
                    : undefined,
            rtt: this.config[IBrowserEmulatorConfig_1.InjectedScript.NAVIGATOR] &&
                (0, setNativeDeviceOverrides_1.canDevtoolsOverrideNetworkState)(this.emulationProfile)
                ? deviceProfile?.rtt
                : undefined,
        };
    }
    constructor(emulationProfile, config) {
        _DefaultBrowserEmulator_sessionPublicIp.set(this, void 0);
        _DefaultBrowserEmulator_sessionLocation.set(this, void 0);
        _DefaultBrowserEmulator_domOverridesBuilder.set(this, void 0);
        // The timezone this emulator filled in (the host's, or the public IP's), as opposed to one that
        // came from the caller or a restored user profile.
        _DefaultBrowserEmulator_defaultedTimezoneId.set(this, void 0);
        // The locale this emulator filled in (the data's default, or one for the public IP's country).
        _DefaultBrowserEmulator_defaultedLocale.set(this, void 0);
        // Set when the geolocation came from the public IP, which must not grant the permission.
        _DefaultBrowserEmulator_isGeolocationFromIp.set(this, false);
        // native mode: whether the caller set a viewport (else Chrome's own window is left alone)
        _DefaultBrowserEmulator_hasCallerViewport.set(this, false);
        this.config = config ?? exports.defaultConfig;
        this.logger = emulationProfile.logger ?? log.createChild(module);
        emulationProfile.deviceProfile ??= {};
        emulationProfile.options ??= {};
        if (!emulationProfile.browserEngine || !emulationProfile.userAgentOption) {
            if (!DefaultBrowserEmulator_1.shouldActivate(emulationProfile))
                throw new Error('Unable to resolve a supported browser profile');
        }
        (0, IResolvedEmulationProfile_1.assertResolvedProfile)(emulationProfile);
        this.emulationProfile = emulationProfile;
        this.isNative = (0, nativeEmulation_1.isNativeEmulation)(emulationProfile);
        if (this.isNative) {
            // Only the network layer uses the data: header order, HTTP/2 settings. Chrome sends them the same way on
            // every operating system, so a Linux host uses the Windows data of its Chrome version.
            const dataOption = nativeDataUserAgentOption(emulationProfile.userAgentOption);
            this.data = dataLoader.as(dataOption);
            this.userAgentData = (0, nativeEmulation_1.hostUserAgentData)(emulationProfile.browserEngine, (0, buildUserAgentData_1.default)(dataOption, this.data)?.brands ?? []);
            return;
        }
        this.data = dataLoader.as(emulationProfile.userAgentOption);
        this.userAgentData = this.getUserAgentData();
        // set default device profile options
        this.deviceHardware = (0, configureDeviceProfile_1.default)(this.deviceProfile, {
            userAgentOption: emulationProfile.userAgentOption,
            architecture: this.userAgentData?.architecture,
            logger: this.logger,
        });
    }
    configure(emulationProfile) {
        (0, IResolvedEmulationProfile_1.assertResolvedProfile)(emulationProfile);
        if (this.isNative) {
            // Chrome's own platform, locale, window and screen. The timezone starts as the host's (Chrome's own) and
            // becomes the public IP's when a GeoIP resolver is configured, as for an emulated session.
            if (!emulationProfile.timezoneId) {
                emulationProfile.timezoneId = Intl.DateTimeFormat().resolvedOptions().timeZone;
                __classPrivateFieldSet(this, _DefaultBrowserEmulator_defaultedTimezoneId, emulationProfile.timezoneId, "f");
            }
            __classPrivateFieldSet(this, _DefaultBrowserEmulator_hasCallerViewport, !!emulationProfile.viewport, "f");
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
            __classPrivateFieldSet(this, _DefaultBrowserEmulator_defaultedLocale, emulationProfile.locale, "f");
        }
        if (Viewports_1.default.isLegacyDefault(emulationProfile.viewport)) {
            // restored from a user profile saved before sessions had a screen per device
            this.logger.info('DeviceProfile.replacedLegacyViewport', {
                deviceId: this.deviceProfile.deviceId,
            });
            emulationProfile.viewport = undefined;
        }
        emulationProfile.viewport ??= Viewports_1.default.getDefault(this.deviceHardware?.screen, this.data.windowFraming);
        this.deviceProfile.viewport = emulationProfile.viewport;
        if (!emulationProfile.timezoneId) {
            // Start with the host's timezone. If a geoIpResolver is configured, onHttpAgentInitialized
            // replaces it with the timezone of the session's public IP before the first page opens.
            emulationProfile.timezoneId = Intl.DateTimeFormat().resolvedOptions().timeZone;
            __classPrivateFieldSet(this, _DefaultBrowserEmulator_defaultedTimezoneId, emulationProfile.timezoneId, "f");
        }
        if (emulationProfile.upstreamProxyUrl && !emulationProfile.upstreamProxyIpMask) {
            if (!hasWarnedAboutProxyIp) {
                hasWarnedAboutProxyIp = true;
                console.warn("You're using an upstreamProxyUrl without a Proxy IP Mask. This can expose the public IP of your host machine via WebRTC leaks in Chrome. To resolve, you can use the upstreamProxyIpMask feature.");
            }
        }
        const { displayMode, showChrome } = emulationProfile.options;
        emulationProfile.browserEngine.isHeaded =
            displayMode !== undefined ? displayMode !== 'headless' : showChrome;
    }
    onDnsConfiguration(settings) {
        (0, configureSessionDns_1.default)(this.emulationProfile, settings);
    }
    onTcpConfiguration(settings) {
        if (DefaultBrowserEmulator_1.enableTcpEmulation) {
            (0, configureSessionTcp_1.default)(this.emulationProfile, settings);
        }
    }
    onTlsConfiguration(settings) {
        (0, configureSessionTls_1.default)(this.emulationProfile, settings);
    }
    beforeHttpRequest(resource) {
        (0, modifyHeaders_1.default)(this.emulationProfile, this.data, this.userAgentData, resource);
    }
    async onHttpAgentInitialized(agent) {
        const profile = this.emulationProfile;
        // `webrtc: false` turns the script off, and the caller's own arguments replace the looked-up ones
        const webRtcConfig = this.config[IBrowserEmulatorConfig_1.InjectedScript.WEBRTC];
        if (profile.upstreamProxyIpMask && profile.upstreamProxyUrl) {
            // a copy: the caller can use one object for many sessions, which each have their own IPs
            const upstreamProxyIpMask = { ...profile.upstreamProxyIpMask };
            profile.upstreamProxyIpMask = upstreamProxyIpMask;
            upstreamProxyIpMask.publicIp ??= await lookupHostPublicIp(upstreamProxyIpMask.ipLookupService);
            upstreamProxyIpMask.proxyIp ??= await (0, lookupPublicIp_1.default)(upstreamProxyIpMask.ipLookupService, agent, profile.upstreamProxyUrl);
            if (upstreamProxyIpMask.proxyIp === upstreamProxyIpMask.publicIp) {
                // the exit check still runs first: when it fails, its error says more
                await this.checkUpstreamProxyExit(agent);
                throw new UpstreamProxyExitError('host-ip', `The proxy exits from this host's own public IP (${upstreamProxyIpMask.proxyIp}), so upstreamProxyIpMask can't hide it. Check upstreamProxyUrl and upstreamProxyIpMask.`, upstreamProxyIpMask.proxyIp);
            }
            this.logger.info('PublicIp Lookup', {
                ...upstreamProxyIpMask,
            });
        }
        await this.checkUpstreamProxyExit(agent);
        await this.applyPublicIpLocation(agent);
        // last: this builds the page scripts, which hold the speech voices of the locale set above
        if (webRtcConfig && typeof webRtcConfig === 'object') {
            this.domOverridesBuilder.add(IBrowserEmulatorConfig_1.InjectedScript.WEBRTC, webRtcConfig);
        }
        else if (webRtcConfig !== false && profile.upstreamProxyIpMask && profile.upstreamProxyUrl) {
            this.domOverridesBuilder.add(IBrowserEmulatorConfig_1.InjectedScript.WEBRTC, {
                localIp: profile.upstreamProxyIpMask.publicIp,
                proxyIp: profile.upstreamProxyIpMask.proxyIp,
            });
        }
    }
    onHttp2SessionConnect(request, settings) {
        (0, configureHttp2Session_1.default)(this.emulationProfile, this.data, request, settings);
    }
    onNewBrowser(browser, options) {
        (0, configureBrowserLaunchArgs_1.configureBrowserLaunchArgs)(browser.engine, options);
        if (!this.isNative)
            (0, configureFontSet_1.default)(browser.engine, this.emulationProfile, this.data);
    }
    addDomOverride(runOn, script, args, callback) {
        if (runOn === 'page') {
            this.domOverridesBuilder.addPageScript(script, args, callback);
        }
        else {
            if (callback) {
                throw new Error("Sorry, we can't add a callback function to a Worker environment.");
            }
            this.domOverridesBuilder.addWorkerScript(script, args);
        }
        return true;
    }
    onClose() {
        __classPrivateFieldGet(this, _DefaultBrowserEmulator_domOverridesBuilder, "f")?.cleanup();
        __classPrivateFieldSet(this, _DefaultBrowserEmulator_domOverridesBuilder, undefined, "f");
    }
    onNewPage(page) {
        // Don't await here! we want to queue all these up to run before the debugger resumes
        const devtools = page.devtoolsSession;
        const emulationProfile = this.emulationProfile;
        if (this.isNative) {
            return Promise.all([
                (0, setNativeUserAgent_1.default)(emulationProfile, devtools, this.userAgentData),
                (0, setTimezone_1.default)(emulationProfile, devtools),
                (0, setLocale_1.default)(emulationProfile, devtools),
                // only a window the caller asked for; else Chrome's own, recorded for the session's records
                __classPrivateFieldGet(this, _DefaultBrowserEmulator_hasCallerViewport, "f")
                    ? (0, setScreensize_1.default)(emulationProfile, page, devtools)
                    : (0, setNativeUserAgent_1.recordNativeViewport)(emulationProfile, page),
                (0, setActiveAndFocused_1.default)(emulationProfile, devtools),
                // only scripts the caller or another plugin added (eg, the WebRTC IP mask)
                (0, setPageDomOverrides_1.default)(this.domOverridesBuilder, this.data, page),
                (0, setGeolocation_1.default)(emulationProfile, page, { grantPermission: !__classPrivateFieldGet(this, _DefaultBrowserEmulator_isGeolocationFromIp, "f") }),
            ]);
        }
        return Promise.all([
            (0, setUserAgent_1.default)(emulationProfile, devtools, this.userAgentData),
            (0, setTimezone_1.default)(emulationProfile, devtools),
            (0, setLocale_1.default)(emulationProfile, devtools),
            (0, setScreensize_1.default)(emulationProfile, page, devtools),
            (0, setActiveAndFocused_1.default)(emulationProfile, devtools),
            (0, setNativeDeviceOverrides_1.default)(devtools, this.nativeOverrides),
            (0, setScrollbars_1.default)(emulationProfile, devtools),
            (0, setPageDomOverrides_1.default)(this.domOverridesBuilder, this.data, page),
            (0, setGeolocation_1.default)(emulationProfile, page, { grantPermission: !__classPrivateFieldGet(this, _DefaultBrowserEmulator_isGeolocationFromIp, "f") }),
        ]);
    }
    onNewFrameProcess(frame) {
        // Don't await here! we want to queue all these up to run before the debugger resumes
        const devtools = frame.devtoolsSession;
        const emulationProfile = this.emulationProfile;
        if (this.isNative) {
            return Promise.all([
                (0, setNativeUserAgent_1.default)(emulationProfile, devtools, this.userAgentData),
                (0, setTimezone_1.default)(emulationProfile, devtools),
                (0, setLocale_1.default)(emulationProfile, devtools),
                (0, setPageDomOverrides_1.default)(this.domOverridesBuilder, this.data, frame.page, frame.devtoolsSession),
                (0, setGeolocation_1.default)(emulationProfile, frame, { grantPermission: !__classPrivateFieldGet(this, _DefaultBrowserEmulator_isGeolocationFromIp, "f") }),
            ]);
        }
        return Promise.all([
            (0, setUserAgent_1.default)(emulationProfile, devtools, this.userAgentData),
            (0, setTimezone_1.default)(emulationProfile, devtools),
            (0, setLocale_1.default)(emulationProfile, devtools),
            (0, setNativeDeviceOverrides_1.default)(devtools, this.nativeOverrides),
            (0, setScrollbars_1.default)(emulationProfile, devtools),
            (0, setPageDomOverrides_1.default)(this.domOverridesBuilder, this.data, frame.page, frame.devtoolsSession),
            (0, setGeolocation_1.default)(emulationProfile, frame, { grantPermission: !__classPrivateFieldGet(this, _DefaultBrowserEmulator_isGeolocationFromIp, "f") }),
        ]);
    }
    onNewWorker(worker) {
        const devtools = worker.devtoolsSession;
        if (this.isNative) {
            return Promise.all([
                (0, setNativeUserAgent_1.default)(this.emulationProfile, devtools, this.userAgentData),
                (0, setWorkerDomOverrides_1.default)(this.domOverridesBuilder, this.data, worker),
            ]);
        }
        return Promise.all([
            (0, setUserAgent_1.default)(this.emulationProfile, devtools, this.userAgentData),
            (0, setNativeDeviceOverrides_1.default)(devtools, {
                ...this.nativeOverrides,
                // a dedicated worker answers "Not supported" and takes its page's network state
                rtt: worker.type === 'worker' ? undefined : this.nativeOverrides.rtt,
            }),
            (0, setWorkerDomOverrides_1.default)(this.domOverridesBuilder, this.data, worker),
        ]);
    }
    /**
     * Fails the session before its first page when the upstream proxy exits somewhere other than the
     * caller expects (`upstreamProxyExitCheck`). The error is coded ERR_UPSTREAM_PROXY_EXIT, or
     * ERR_UPSTREAM_PROXY_CONNECT when the proxy itself could not be used.
     */
    async checkUpstreamProxyExit(agent) {
        const profile = this.emulationProfile;
        const check = profile.upstreamProxyExitCheck;
        if (!profile.upstreamProxyUrl || !(check?.countryCode || check?.rejectHostingNetwork))
            return;
        if (DefaultBrowserEmulator_1.geoIpResolver === undefined) {
            DefaultBrowserEmulator_1.geoIpResolver = (0, GeoIp_1.getDefaultGeoIpResolver)();
        }
        const resolver = DefaultBrowserEmulator_1.geoIpResolver;
        if (!resolver) {
            throw new Error('upstreamProxyExitCheck needs an IP database: set ULX_GEOIP_DB (countries) and ULX_GEOIP_ASN_DB (networks), or assign DefaultBrowserEmulator.geoIpResolver.');
        }
        // set as soon as it is known, for the error when the location lookup fails
        let foundExitIp;
        let lookup;
        try {
            lookup = await withTimeout(async (signal) => {
                foundExitIp = await this.lookupSessionPublicIp(agent, signal);
                const ipLocation = await this.lookupSessionLocation(foundExitIp, resolver);
                return { exitIp: foundExitIp, location: ipLocation };
            }, DefaultBrowserEmulator_1.geoIpLookupTimeoutMs);
        }
        catch (error) {
            if ((0, UpstreamProxyErrors_1.isUpstreamProxyConnectError)(error))
                throw error;
            throw new UpstreamProxyExitError('lookup-failed', `The proxy's exit IP could not be looked up (${error.message})`, foundExitIp);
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
                throw new UpstreamProxyExitError('lookup-failed', `No country is known for the proxy's exit IP (${exitIp})`, exitIp, exitDetails);
            }
            if (location.countryCode.toUpperCase() !== check.countryCode.toUpperCase()) {
                throw new UpstreamProxyExitError('country-mismatch', `The proxy exits in ${location.countryCode}, not ${check.countryCode.toUpperCase()} (exit IP ${exitIp})`, exitIp, exitDetails);
            }
        }
        if (check.rejectHostingNetwork) {
            if (location?.isHostingNetwork === undefined) {
                this.logger.warn("UpstreamProxyExitCheck: the network of the proxy's exit IP is unknown, so it was not checked. Set ULX_GEOIP_ASN_DB to check it.", { exitIp });
            }
            else if (location.isHostingNetwork) {
                throw new UpstreamProxyExitError('hosting-network', `The proxy exits from a hosting network (${[`AS${location.asn ?? '?'}`, location.asOrganization].filter(Boolean).join(' ')}, exit IP ${exitIp})`, exitIp, exitDetails);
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
    async applyPublicIpLocation(agent) {
        const profile = this.emulationProfile;
        if (DefaultBrowserEmulator_1.geoIpResolver === undefined) {
            DefaultBrowserEmulator_1.geoIpResolver = (0, GeoIp_1.getDefaultGeoIpResolver)();
        }
        const resolver = DefaultBrowserEmulator_1.geoIpResolver;
        const wantsTimezone = this.isTimezoneDefaulted();
        const wantsLocale = this.isLocaleFromIpEnabled() && this.isLocaleDefaulted();
        const wantsGeolocation = this.isGeolocationFromIpEnabled() && !profile.geolocation;
        if (!resolver || !(wantsTimezone || wantsLocale || wantsGeolocation))
            return;
        const ipLookupService = profile.upstreamProxyIpMask?.ipLookupService;
        const startedAt = Date.now();
        // set as soon as it is known, for the warning when the location lookup fails
        let foundPublicIp;
        let lookup;
        try {
            lookup = await withTimeout(async (signal) => {
                foundPublicIp = await this.lookupSessionPublicIp(agent, signal);
                const ipLocation = await this.lookupSessionLocation(foundPublicIp, resolver);
                return { publicIp: foundPublicIp, location: ipLocation };
            }, DefaultBrowserEmulator_1.geoIpLookupTimeoutMs);
        }
        catch (error) {
            const publicIp = foundPublicIp;
            // If the host's own IP can't be looked up (or the lookup hangs), don't make each of the next
            // sessions wait for it as well.
            if (!publicIp && !profile.upstreamProxyUrl && !isHostPublicIpLookupPaused(ipLookupService)) {
                pauseHostPublicIpLookup(ipLookupService, startedAt);
            }
            this.logger.warn(wantsTimezone
                ? 'Could not find a timezone for the public IP of this session. Using the host timezone.'
                : 'Could not find the location of the public IP of this session. Using the defaults.', { publicIp, timezoneId: profile.timezoneId, locale: profile.locale, error });
            return;
        }
        const { publicIp, location } = lookup;
        if (wantsTimezone)
            this.setTimezoneFromLocation(publicIp, location);
        if (wantsLocale)
            this.setLocaleFromLocation(publicIp, location);
        if (wantsGeolocation)
            this.setGeolocationFromLocation(publicIp, location);
    }
    setTimezoneFromLocation(publicIp, location) {
        const timezoneId = location?.timezoneId;
        // the caller may have configured a timezone while the lookup was in progress
        if (!this.isTimezoneDefaulted())
            return;
        if (!(0, GeoIp_1.isValidTimezoneId)(timezoneId)) {
            this.logger.warn('Could not find a timezone for the public IP of this session. Using the host timezone.', {
                publicIp,
                timezoneId: this.emulationProfile.timezoneId,
                error: timezoneId
                    ? `The location of this IP has an unknown timezone (${timezoneId})`
                    : 'No timezone is known for this IP',
            });
            return;
        }
        this.emulationProfile.timezoneId = timezoneId;
        __classPrivateFieldSet(this, _DefaultBrowserEmulator_defaultedTimezoneId, timezoneId, "f");
        this.logger.info('Timezone set from public IP', { publicIp, timezoneId });
    }
    setLocaleFromLocation(publicIp, location) {
        if (!this.isLocaleDefaulted())
            return;
        const countryCode = location?.countryCode;
        const locale = (0, localeAndGeolocationFromIp_1.pickLocaleForCountry)(countryCode);
        if (!locale) {
            this.logger.warn('Could not find a language for the public IP of this session. Using the default locale.', { publicIp, countryCode, locale: this.emulationProfile.locale });
            return;
        }
        this.emulationProfile.locale = locale;
        __classPrivateFieldSet(this, _DefaultBrowserEmulator_defaultedLocale, locale, "f");
        this.logger.info('Locale set from public IP', { publicIp, countryCode, locale });
    }
    setGeolocationFromLocation(publicIp, location) {
        if (this.emulationProfile.geolocation)
            return;
        const geolocation = (0, localeAndGeolocationFromIp_1.geolocationNear)(location);
        if (!geolocation) {
            this.logger.warn('Could not find a position for the public IP of this session.', {
                publicIp,
            });
            return;
        }
        this.emulationProfile.geolocation = geolocation;
        this.emulationProfile.isGeolocationInferred = true;
        __classPrivateFieldSet(this, _DefaultBrowserEmulator_isGeolocationFromIp, true, "f");
        this.logger.info('Geolocation set from public IP', { publicIp, geolocation });
    }
    getUserAgentData() {
        const userAgentData = (0, buildUserAgentData_1.default)(this.emulationProfile.userAgentOption, this.data);
        const userAgentOption = this.emulationProfile.userAgentOption;
        if (userAgentData &&
            userAgentOption.uaClientHintsPlatformVersion !== userAgentData.platformVersion) {
            // keep the option (saved with user profiles) in step with what the session reports. A copy, because
            // parsed options are cached and shared.
            this.emulationProfile.userAgentOption = {
                ...userAgentOption,
                uaClientHintsPlatformVersion: userAgentData.platformVersion,
            };
        }
        return userAgentData;
    }
    isLocaleDefaulted() {
        const { locale } = this.emulationProfile;
        // native mode starts without one: Chrome's own
        return !locale || locale === __classPrivateFieldGet(this, _DefaultBrowserEmulator_defaultedLocale, "f");
    }
    isLocaleFromIpEnabled() {
        return this.emulationProfile.localeFromIp ?? DefaultBrowserEmulator_1.localeFromIp;
    }
    isGeolocationFromIpEnabled() {
        return this.emulationProfile.geolocationFromIp ?? DefaultBrowserEmulator_1.geolocationFromIp;
    }
    isTimezoneDefaulted() {
        return (!!__classPrivateFieldGet(this, _DefaultBrowserEmulator_defaultedTimezoneId, "f") && this.emulationProfile.timezoneId === __classPrivateFieldGet(this, _DefaultBrowserEmulator_defaultedTimezoneId, "f"));
    }
    lookupSessionLocation(publicIp, resolver) {
        // the exit check, timezone, locale and geolocation all need it: look it up once per session
        __classPrivateFieldGet(this, _DefaultBrowserEmulator_sessionLocation, "f") ?? __classPrivateFieldSet(this, _DefaultBrowserEmulator_sessionLocation, Promise.resolve(resolver.lookup(publicIp)), "f");
        return __classPrivateFieldGet(this, _DefaultBrowserEmulator_sessionLocation, "f");
    }
    lookupSessionPublicIp(agent, signal) {
        // the exit check and the timezone both need it: look it up once per session
        __classPrivateFieldGet(this, _DefaultBrowserEmulator_sessionPublicIp, "f") ?? __classPrivateFieldSet(this, _DefaultBrowserEmulator_sessionPublicIp, this.lookupSessionPublicIpUncached(agent, signal), "f");
        return __classPrivateFieldGet(this, _DefaultBrowserEmulator_sessionPublicIp, "f");
    }
    async lookupSessionPublicIpUncached(agent, signal) {
        const { upstreamProxyUrl, upstreamProxyIpMask } = this.emulationProfile;
        const ipLookupService = upstreamProxyIpMask?.ipLookupService;
        if (upstreamProxyUrl) {
            const proxyIp = upstreamProxyIpMask?.proxyIp ??
                (await (0, lookupPublicIp_1.default)(ipLookupService, agent, upstreamProxyUrl, signal));
            const ip = proxyIp?.trim();
            if (!ip)
                throw new Error("The upstream proxy's exit IP could not be found");
            return ip;
        }
        if (upstreamProxyIpMask?.publicIp)
            return upstreamProxyIpMask.publicIp.trim();
        if (isHostPublicIpLookupPaused(ipLookupService)) {
            throw new Error('The public IP of this host could not be looked up. Not retrying yet.');
        }
        // cached by lookupPublicIp after the first success
        const hostIp = (await lookupHostPublicIp(ipLookupService, signal))?.trim();
        if (!hostIp)
            throw new Error('The public IP of this host could not be found');
        return hostIp;
    }
    static shouldActivate(emulationProfile) {
        if ((0, nativeEmulation_1.isNativeEmulation)(emulationProfile)) {
            // The Chrome the selector (or a restored user profile) names; the machine is always this one
            try {
                emulationProfile.browserEngine ??= emulationProfile.userAgentOption
                    ? DefaultBrowserEmulator_1.getBrowserEngine(emulationProfile.userAgentOption)
                    : DefaultBrowserEmulator_1.selectBrowserMeta(emulationProfile.customEmulatorConfig?.userAgentSelector).browserEngine;
                emulationProfile.userAgentOption = (0, nativeEmulation_1.hostUserAgentOption)(emulationProfile.browserEngine);
                nativeDataUserAgentOption(emulationProfile.userAgentOption);
            }
            catch (error) {
                emulationProfile.logger?.error('Failed to select a Chrome for native mode.', { error });
                return false;
            }
            return true;
        }
        if (emulationProfile.userAgentOption &&
            !userAgentOptions.hasDataSupport(emulationProfile.userAgentOption)) {
            emulationProfile.logger?.info("DefaultBrowserEmulator doesn't have data file for the provided userAgentOption", { userAgentOption: emulationProfile.userAgentOption });
            return false;
        }
        // assign a browser engine and user agent option if not provided
        if (!emulationProfile.userAgentOption) {
            const userAgentSelector = emulationProfile.customEmulatorConfig?.userAgentSelector;
            try {
                if (emulationProfile.browserEngine) {
                    // the caller's own engine (its executable, user data directory and arguments) is the one to launch
                    emulationProfile.userAgentOption = selectUserAgentOptionForEngine(emulationProfile.browserEngine, userAgentSelector, emulationProfile.logger);
                }
                else {
                    const { browserEngine, userAgentOption } = DefaultBrowserEmulator_1.selectBrowserMeta(userAgentSelector);
                    emulationProfile.browserEngine = browserEngine;
                    emulationProfile.userAgentOption = userAgentOption;
                }
                (0, configureDeviceProfile_1.dropDeviceOfOtherSystem)(emulationProfile);
            }
            catch (e) {
                emulationProfile.logger?.error('Failed to instantiate a default browser engine. Check installed Chrome packages.', {
                    error: e,
                });
                return false;
            }
        }
        if (emulationProfile.userAgentOption && !emulationProfile.browserEngine) {
            try {
                emulationProfile.browserEngine = DefaultBrowserEmulator_1.getBrowserEngine(emulationProfile.userAgentOption);
            }
            catch (e) {
                emulationProfile.logger?.error('Failed to get a browser engine for the configured userAgentOption', {
                    error: e,
                    userAgentOption: emulationProfile.userAgentOption,
                });
                return false;
            }
        }
        return true;
    }
    static selectBrowserMeta(userAgentSelector) {
        const userAgentOption = (0, selectUserAgentOption_1.default)(userAgentSelector, userAgentOptions);
        const browserEngine = this.getBrowserEngine(userAgentOption);
        return { browserEngine, userAgentOption };
    }
    static getBrowserEngine(userAgentOption) {
        const { browserName, browserVersion } = userAgentOption;
        const browserEngineId = `${browserName}-${browserVersion.major}-${browserVersion.minor}`;
        const browserEngineOption = (0, selectBrowserEngineOption_1.default)(browserEngineId, dataLoader.browserEngineOptions);
        if (!browserEngineOption)
            throw new Error(`Unable to load BrowserEngine (${browserEngineId})`);
        return new BrowserEngine_1.default(browserEngineOption);
    }
    static default() {
        if (!exports.defaultBrowserEngine) {
            throw new Error('No Chrome with emulator data is installed');
        }
        return new BrowserEngine_1.default(exports.defaultBrowserEngine);
    }
};
_DefaultBrowserEmulator_sessionPublicIp = new WeakMap();
_DefaultBrowserEmulator_sessionLocation = new WeakMap();
_DefaultBrowserEmulator_domOverridesBuilder = new WeakMap();
_DefaultBrowserEmulator_defaultedTimezoneId = new WeakMap();
_DefaultBrowserEmulator_defaultedLocale = new WeakMap();
_DefaultBrowserEmulator_isGeolocationFromIp = new WeakMap();
_DefaultBrowserEmulator_hasCallerViewport = new WeakMap();
DefaultBrowserEmulator.id = package_json_1.name;
// Should the system attempt to manipulate tcp settings to match the emulated OS. NOTE that this can affect tcp performance.
DefaultBrowserEmulator.enableTcpEmulation = false;
// How long a session waits for its public IP and location before it uses the host's timezone.
DefaultBrowserEmulator.geoIpLookupTimeoutMs = 5e3;
/**
 * Default for sessions that don't set `localeFromIp`: when a session has no locale, use a language of
 * the country its IP address is in. Off by default, because websites then answer in that language.
 */
DefaultBrowserEmulator.localeFromIp = false;
/**
 * Default for sessions that don't set `geolocationFromIp`: when a session has no geolocation, emulate
 * a position near its IP address's location (the permission is not granted).
 */
DefaultBrowserEmulator.geolocationFromIp = false;
DefaultBrowserEmulator = DefaultBrowserEmulator_1 = __decorate([
    IUnblockedPlugin_1.UnblockedPluginClassDecorator
], DefaultBrowserEmulator);
exports.default = DefaultBrowserEmulator;
/**
 * A user agent of the engine's own Chrome version, unless the caller selected one.
 */
function selectUserAgentOptionForEngine(browserEngine, userAgentSelector, logger) {
    if (userAgentSelector)
        return (0, selectUserAgentOption_1.default)(userAgentSelector, userAgentOptions);
    const { fullVersion } = browserEngine;
    try {
        return (0, selectUserAgentOption_1.default)(`~ chrome = ${fullVersion.split('.')[0]}`, userAgentOptions);
    }
    catch (error) {
        logger?.warn('No installed emulator data matches the version of the configured browserEngine. Using the default user agent.', { fullVersion, error });
        return (0, selectUserAgentOption_1.default)(undefined, userAgentOptions);
    }
}
/**
 * The emulator data a native session uses for its network layer: the host operating system's, or Windows' for
 * a Linux host (no Linux data is collected; Chrome's header order and HTTP/2 settings don't depend on it).
 */
function nativeDataUserAgentOption(userAgentOption) {
    const host = (0, nativeEmulation_1.getHostOperatingSystem)();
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
            throw new Error(`Native mode needs the emulator data of ${browserId} for ${osName} (header order, HTTP/2 settings), and there is none`);
        }
    }
    return option;
}
class UpstreamProxyExitError extends Error {
    constructor(reason, message, exitIp, details) {
        super(message);
        this.reason = reason;
        this.exitIp = exitIp;
        this.name = 'UpstreamProxyExitError';
        this.code = UpstreamProxyErrors_1.UpstreamProxyErrorCode.Exit;
        if (details?.exitCountryCode)
            this.exitCountryCode = details.exitCountryCode;
        if (details?.exitAsn)
            this.exitAsn = details.exitAsn;
        if (details?.exitAsOrganization)
            this.exitAsOrganization = details.exitAsOrganization;
    }
}
async function lookupHostPublicIp(ipLookupService, signal) {
    const ip = await (0, lookupPublicIp_1.default)(ipLookupService, undefined, undefined, signal);
    hostPublicIpLookupsByService.set(ipLookupService, { succeededAt: Date.now() });
    return ip;
}
function pauseHostPublicIpLookup(ipLookupService, startedAt) {
    const succeededAt = hostPublicIpLookupsByService.get(ipLookupService)?.succeededAt ?? 0;
    // another session got an answer in the meantime, which is cached
    if (succeededAt >= startedAt)
        return;
    hostPublicIpLookupsByService.set(ipLookupService, { failedAt: Date.now() });
}
function isHostPublicIpLookupPaused(ipLookupService) {
    const failedAt = hostPublicIpLookupsByService.get(ipLookupService)?.failedAt ?? 0;
    return Date.now() - failedAt < hostPublicIpRetryDelayMs;
}
function withTimeout(run, timeoutMs) {
    const controller = new AbortController();
    const promise = run(controller.signal);
    let timer;
    const timeout = new Promise((_resolve, reject) => {
        timer = setTimeout(() => {
            reject(new Error(`Timed out after ${timeoutMs}ms`));
            controller.abort();
        }, timeoutMs);
    });
    // if the timeout wins, a later failure of the abandoned promise must not go unhandled
    promise.catch(() => null);
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
//# sourceMappingURL=index.js.map
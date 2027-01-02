"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = loadDomOverrides;
exports.canDevtoolsSetEveryClientHint = canDevtoolsSetEveryClientHint;
exports.needsSharedWorkerBlobWrapper = needsSharedWorkerBlobWrapper;
const DomOverridesBuilder_1 = __importDefault(require("./DomOverridesBuilder"));
const setNativeDeviceOverrides_1 = require("./helpers/setNativeDeviceOverrides");
const Devices_1 = require("./Devices");
const voicesForLocale_1 = __importDefault(require("./helpers/voicesForLocale"));
const mediaAnswers_1 = __importDefault(require("./helpers/mediaAnswers"));
const mediaTypes_1 = __importDefault(require("./helpers/mediaTypes"));
const linuxFlaggedFeatures_1 = require("./helpers/linuxFlaggedFeatures");
const IBrowserEmulatorConfig_1 = require("../interfaces/IBrowserEmulatorConfig");
function loadDomOverrides(config, emulationProfile, data, userAgentData) {
    const domOverrides = new DomOverridesBuilder_1.default(config);
    const deviceProfile = emulationProfile.deviceProfile;
    const isHeadless = emulationProfile.browserEngine.isHeaded !== true &&
        emulationProfile.browserEngine.isHeadlessNew !== true;
    const locale = emulationProfile.locale;
    const voices = (0, voicesForLocale_1.default)(data.speech.voices, locale);
    let domPolyfill = data.domPolyfill;
    // On Linux, Chrome runs with Web Bluetooth and Web Share turned on (#98): they're Chrome's own, not polyfills
    if (domPolyfill && (0, linuxFlaggedFeatures_1.shouldEnableLinuxFlaggedFeatures)()) {
        const split = (0, linuxFlaggedFeatures_1.splitPolyfillForNativeFeatures)(domPolyfill);
        domPolyfill = split.polyfill;
        domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.NATIVE_FEATURES, split.nativeFeatures);
    }
    const consolePluginUsed = !!config[IBrowserEmulatorConfig_1.InjectedScript.CONSOLE];
    domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.ERROR, {
        removeInjectedLines: true,
        applyStackTraceLimit: true,
        fixConsoleStack: consolePluginUsed,
    }, { registerWorkerOverride: true });
    domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.CONSOLE, undefined, {
        registerWorkerOverride: true,
    });
    domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.MEDIA_DEVICES_PROTOTYPE_ENUMERATE_DEVICES, {
        groupId: deviceProfile.videoDevice?.groupId,
        deviceId: deviceProfile.videoDevice?.deviceId,
    });
    // Media questions get the emulated machine's recorded answers, not the host's (#269)
    // (arguments in the config don't need recorded ones)
    const media = (0, mediaAnswers_1.default)(data.codecs);
    if (media || hasArguments(config[IBrowserEmulatorConfig_1.InjectedScript.MEDIA_CAPABILITIES])) {
        domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.MEDIA_CAPABILITIES, media, {
            registerWorkerOverride: true,
        });
    }
    // and so do the media types it can play, record and send over WebRTC (#282). These are window-only
    const types = (0, mediaTypes_1.default)(data.codecs);
    if (types || hasArguments(config[IBrowserEmulatorConfig_1.InjectedScript.MEDIA_TYPES])) {
        domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.MEDIA_TYPES, types);
    }
    const { webRtcAudioCodecs, webRtcVideoCodecs } = data.codecs ?? {};
    if (Array.isArray(webRtcAudioCodecs) ||
        Array.isArray(webRtcVideoCodecs) ||
        hasArguments(config[IBrowserEmulatorConfig_1.InjectedScript.RTC_RTP_SENDER_GETCAPABILITIES])) {
        domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.RTC_RTP_SENDER_GETCAPABILITIES, {
            audioCodecs: Array.isArray(webRtcAudioCodecs) ? webRtcAudioCodecs : [],
            videoCodecs: Array.isArray(webRtcVideoCodecs) ? webRtcVideoCodecs : [],
        });
    }
    domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.NAVIGATOR, {
        userAgentString: emulationProfile.userAgentOption.string,
        platform: required(emulationProfile.windowNavigatorPlatform, 'windowNavigatorPlatform'),
        headless: isHeadless,
        pdfViewerEnabled: data.windowNavigator.navigator.pdfViewerEnabled?._$value,
        userAgentData,
        replaceUserAgentData: !canDevtoolsSetEveryClientHint(emulationProfile),
        // Chrome 142 and later report the RTT natively (lib/helpers/setNativeDeviceOverrides, #46)
        rtt: (0, setNativeDeviceOverrides_1.canDevtoolsOverrideNetworkState)(emulationProfile)
            ? undefined
            : emulationProfile.deviceProfile.rtt,
    }, { registerWorkerOverride: true });
    domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.NAVIGATOR_DEVICE_MEMORY, {
        memory: required(deviceProfile.deviceMemory, 'deviceMemory'),
        storageTib: deviceProfile.deviceStorageTib,
        maxHeapSize: required(deviceProfile.maxHeapSize, 'maxHeapSize'),
        heapSizeBuckets: (0, Devices_1.memorySizeBuckets)(),
        patchHeapSizeLimit: (0, Devices_1.needsHeapSizeLimitPatch)(required(deviceProfile.maxHeapSize, 'maxHeapSize'), Number.parseInt(emulationProfile.browserEngine?.fullVersion?.split('.')[0], 10)),
    }, { registerWorkerOverride: true });
    // Chrome sets navigator.hardwareConcurrency itself in pages, frames and workers (lib/helpers/
    // setNativeDeviceOverrides, #46), except in a frame that was removed from its page: there its navigator reports
    // the host's cores. Pages keep the script for that case; workers have no detached frames and don't need it.
    domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.NAVIGATOR_HARDWARE_CONCURRENCY, {
        concurrency: required(deviceProfile.hardwareConcurrency, 'hardwareConcurrency'),
    });
    domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.POLYFILL_ADD, {
        itemsToAdd: domPolyfill?.add ?? [],
    });
    domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.POLYFILL_MODIFY, {
        // viewport.segments describe the page's own viewport, which Chrome reports from the emulated window: the
        // recorded value is the profiling machine's window size, wrong for any other window (#98)
        itemsToModify: (domPolyfill?.modify ?? []).filter(x => !String(x.propertyName).includes('.viewport.segments.')),
    });
    domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.POLYFILL_REMOVE, {
        itemsToRemove: domPolyfill?.remove ?? [],
    });
    domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.POLYFILL_REORDER, {
        itemsToReorder: domPolyfill?.reorder ?? [],
    });
    // Workers get their own polyfill: the window's would add window-only interfaces and put globals in the window's
    // order (#271)
    const workerDomPolyfill = data.workerDomPolyfill;
    if (workerDomPolyfill) {
        domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.WORKER_POLYFILL, 
        // the agent runs it once Chrome has installed all of the worker's globals (#305)
        { byWorkerType: workerDomPolyfill, deferUntilBeforeScriptExecution: true }, { registerWorkerOverride: true });
    }
    // Chrome 158 holds a shared worker built from a blob: URL until the emulator's commands ran, like any other
    // worker. Older Chrome starts it at once, so there the script wraps the worker's source to wait (#182).
    if (needsSharedWorkerBlobWrapper(emulationProfile)) {
        domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.SHAREDWORKER_PROTOTYPE, undefined, {
            registerWorkerOverride: true,
        });
    }
    domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.SPEECH_SYNTHESIS_GETVOICES, { voices });
    const frame = data.windowFraming;
    const viewport = required(emulationProfile.viewport, 'viewport');
    const { screenWidth, screenHeight, screenAvailWidth, screenAvailHeight } = viewport;
    domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.WINDOW_SCREEN, {
        unAvailHeight: screenHeight !== undefined && screenAvailHeight !== undefined
            ? screenHeight - screenAvailHeight
            : frame.screenGapTop + frame.screenGapBottom,
        unAvailWidth: screenWidth !== undefined && screenAvailWidth !== undefined
            ? screenWidth - screenAvailWidth
            : frame.screenGapLeft + frame.screenGapRight,
        availTop: viewport.screenAvailTop ?? frame.screenGapTop,
        availLeft: viewport.screenAvailLeft ?? frame.screenGapLeft,
        colorDepth: viewport.colorDepth ?? frame.colorDepth,
    });
    // Chrome doesn't report an error whose default is prevented, so not in a session that asks for page errors
    if (emulationProfile.options?.pageErrors !== true) {
        domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.UNHANDLED_ERRORS_AND_REJECTIONS, { preventDefaultUncaughtError: true, preventDefaultUnhandledRejection: true }, { registerWorkerOverride: true });
    }
    domOverrides.addOverrideAndUseConfig(IBrowserEmulatorConfig_1.InjectedScript.WEBGL_RENDERING_CONTEXT_PROTOTYPE_GETPARAMETERS, {
        parameters: deviceProfile.webGlParameters ?? {},
        webGl2Parameters: deviceProfile.webGl2Parameters,
        extensions: deviceProfile.webGlExtensions,
        webGl2Extensions: deviceProfile.webGl2Extensions,
        shaderPrecisionFormats: deviceProfile.webGlShaderPrecisionFormats,
    }, { registerWorkerOverride: true });
    return domOverrides;
}
// a script's config can be its arguments instead of on or off
function hasArguments(scriptConfig) {
    return !!scriptConfig && typeof scriptConfig === 'object';
}
// configure() and configureDeviceProfile fill these in before the first page
function required(value, name) {
    if (value === undefined)
        throw new Error(`The emulation profile has no ${name}`);
    return value;
}
/**
 * Chrome before 139 can't take formFactors in Emulation.setUserAgentOverride, and reports an empty
 * list instead of real Chrome's ["Desktop"]. Those versions get navigator.userAgentData from the
 * injected script, from the same values.
 */
function canDevtoolsSetEveryClientHint(emulationProfile) {
    const major = Number.parseInt(emulationProfile.browserEngine?.fullVersion?.split('.')[0], 10);
    return !Number.isFinite(major) || major >= 139;
}
/**
 * Chrome before 158 runs a shared worker built from a blob: URL before Hero's DevTools commands reach it (measured
 * on Chrome 130 and 135; a line-0 breakpoint doesn't hold it either). Chrome 158 holds it until
 * Runtime.runIfWaitingForDebugger, so the page needs no SharedWorker wrapper, which a page can notice (#182).
 */
function needsSharedWorkerBlobWrapper(emulationProfile) {
    const major = Number.parseInt(emulationProfile.browserEngine?.fullVersion?.split('.')[0], 10);
    return Number.isFinite(major) && major < 158;
}
//# sourceMappingURL=loadDomOverrides.js.map
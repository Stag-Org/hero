import IResolvedEmulationProfile from './IResolvedEmulationProfile';
import IBrowserData, { IDataCodecs } from '../interfaces/IBrowserData';
import IUserAgentData from '../interfaces/IUserAgentData';
import DomOverridesBuilder from './DomOverridesBuilder';
import { canDevtoolsOverrideNetworkState } from './helpers/setNativeDeviceOverrides';
import { memorySizeBuckets, needsHeapSizeLimitPatch } from './Devices';
import voicesForLocale from './helpers/voicesForLocale';
import mediaAnswers from './helpers/mediaAnswers';
import mediaTypes from './helpers/mediaTypes';
import {
  shouldEnableLinuxFlaggedFeatures,
  splitPolyfillForNativeFeatures,
} from './helpers/linuxFlaggedFeatures';
import IBrowserEmulatorConfig, { InjectedScript } from '../interfaces/IBrowserEmulatorConfig';

export default function loadDomOverrides(
  config: IBrowserEmulatorConfig,
  emulationProfile: IResolvedEmulationProfile,
  data: IBrowserData,
  userAgentData: IUserAgentData | null,
): DomOverridesBuilder {
  const domOverrides = new DomOverridesBuilder(config);

  const deviceProfile = emulationProfile.deviceProfile;
  const isHeadless =
    emulationProfile.browserEngine.isHeaded !== true &&
    emulationProfile.browserEngine.isHeadlessNew !== true;

  const locale = emulationProfile.locale;
  const voices = voicesForLocale(data.speech.voices, locale);

  let domPolyfill = data.domPolyfill;
  // On Linux, Chrome runs with Web Bluetooth and Web Share turned on (#98): they're Chrome's own, not polyfills
  if (domPolyfill && shouldEnableLinuxFlaggedFeatures()) {
    const split = splitPolyfillForNativeFeatures(domPolyfill);
    domPolyfill = split.polyfill;
    domOverrides.addOverrideAndUseConfig(InjectedScript.NATIVE_FEATURES, split.nativeFeatures);
  }

  const consolePluginUsed = !!config[InjectedScript.CONSOLE];
  domOverrides.addOverrideAndUseConfig(
    InjectedScript.ERROR,
    {
      removeInjectedLines: true,
      applyStackTraceLimit: true,
      fixConsoleStack: consolePluginUsed,
    },
    { registerWorkerOverride: true },
  );

  domOverrides.addOverrideAndUseConfig(InjectedScript.CONSOLE, undefined, {
    registerWorkerOverride: true,
  });

  domOverrides.addOverrideAndUseConfig(InjectedScript.MEDIA_DEVICES_PROTOTYPE_ENUMERATE_DEVICES, {
    groupId: deviceProfile.videoDevice?.groupId,
    deviceId: deviceProfile.videoDevice?.deviceId,
  });

  // Media questions get the emulated machine's recorded answers, not the host's (#269)
  // (arguments in the config don't need recorded ones)
  const media = mediaAnswers(data.codecs);
  if (media || hasArguments(config[InjectedScript.MEDIA_CAPABILITIES])) {
    domOverrides.addOverrideAndUseConfig(InjectedScript.MEDIA_CAPABILITIES, media, {
      registerWorkerOverride: true,
    });
  }
  // and so do the media types it can play, record and send over WebRTC (#282). These are window-only
  const types = mediaTypes(data.codecs);
  if (types || hasArguments(config[InjectedScript.MEDIA_TYPES])) {
    domOverrides.addOverrideAndUseConfig(InjectedScript.MEDIA_TYPES, types);
  }
  const { webRtcAudioCodecs, webRtcVideoCodecs } = data.codecs ?? ({} as IDataCodecs);
  if (
    Array.isArray(webRtcAudioCodecs) ||
    Array.isArray(webRtcVideoCodecs) ||
    hasArguments(config[InjectedScript.RTC_RTP_SENDER_GETCAPABILITIES])
  ) {
    domOverrides.addOverrideAndUseConfig(InjectedScript.RTC_RTP_SENDER_GETCAPABILITIES, {
      audioCodecs: Array.isArray(webRtcAudioCodecs) ? webRtcAudioCodecs : [],
      videoCodecs: Array.isArray(webRtcVideoCodecs) ? webRtcVideoCodecs : [],
    });
  }

  domOverrides.addOverrideAndUseConfig(
    InjectedScript.NAVIGATOR,
    {
      userAgentString: emulationProfile.userAgentOption.string,
      platform: required(emulationProfile.windowNavigatorPlatform, 'windowNavigatorPlatform'),
      headless: isHeadless,
      pdfViewerEnabled: data.windowNavigator.navigator.pdfViewerEnabled?._$value,
      userAgentData,
      replaceUserAgentData: !canDevtoolsSetEveryClientHint(emulationProfile),
      // Chrome 142 and later report the RTT natively (lib/helpers/setNativeDeviceOverrides, #46)
      rtt: canDevtoolsOverrideNetworkState(emulationProfile)
        ? undefined
        : emulationProfile.deviceProfile.rtt,
    },
    { registerWorkerOverride: true },
  );

  domOverrides.addOverrideAndUseConfig(
    InjectedScript.NAVIGATOR_DEVICE_MEMORY,
    {
      memory: required(deviceProfile.deviceMemory, 'deviceMemory'),
      storageTib: deviceProfile.deviceStorageTib,
      maxHeapSize: required(deviceProfile.maxHeapSize, 'maxHeapSize'),
      heapSizeBuckets: memorySizeBuckets(),
      patchHeapSizeLimit: needsHeapSizeLimitPatch(
        required(deviceProfile.maxHeapSize, 'maxHeapSize'),
        Number.parseInt(emulationProfile.browserEngine?.fullVersion?.split('.')[0], 10),
      ),
    },
    { registerWorkerOverride: true },
  );

  // Chrome sets navigator.hardwareConcurrency itself in pages, frames and workers (lib/helpers/
  // setNativeDeviceOverrides, #46), except in a frame that was removed from its page: there its navigator reports
  // the host's cores. Pages keep the script for that case; workers have no detached frames and don't need it.
  domOverrides.addOverrideAndUseConfig(InjectedScript.NAVIGATOR_HARDWARE_CONCURRENCY, {
    concurrency: required(deviceProfile.hardwareConcurrency, 'hardwareConcurrency'),
  });

  domOverrides.addOverrideAndUseConfig(InjectedScript.POLYFILL_ADD, {
    itemsToAdd: domPolyfill?.add ?? [],
  });

  domOverrides.addOverrideAndUseConfig(InjectedScript.POLYFILL_MODIFY, {
    // viewport.segments describe the page's own viewport, which Chrome reports from the emulated window: the
    // recorded value is the profiling machine's window size, wrong for any other window (#98)
    itemsToModify: (domPolyfill?.modify ?? []).filter(
      x => !String(x.propertyName).includes('.viewport.segments.'),
    ),
  });

  domOverrides.addOverrideAndUseConfig(InjectedScript.POLYFILL_REMOVE, {
    itemsToRemove: domPolyfill?.remove ?? [],
  });

  domOverrides.addOverrideAndUseConfig(InjectedScript.POLYFILL_REORDER, {
    itemsToReorder: domPolyfill?.reorder ?? [],
  });

  // Workers get their own polyfill: the window's would add window-only interfaces and put globals in the window's
  // order (#271)
  const workerDomPolyfill = data.workerDomPolyfill;
  if (workerDomPolyfill) {
    domOverrides.addOverrideAndUseConfig(
      InjectedScript.WORKER_POLYFILL,
      // the agent runs it once Chrome has installed all of the worker's globals (#305)
      { byWorkerType: workerDomPolyfill, deferUntilBeforeScriptExecution: true },
      { registerWorkerOverride: true },
    );
  }

  // Chrome 158 holds a shared worker built from a blob: URL until the emulator's commands ran, like any other
  // worker. Older Chrome starts it at once, so there the script wraps the worker's source to wait (#182).
  if (needsSharedWorkerBlobWrapper(emulationProfile)) {
    domOverrides.addOverrideAndUseConfig(InjectedScript.SHAREDWORKER_PROTOTYPE, undefined, {
      registerWorkerOverride: true,
    });
  }

  domOverrides.addOverrideAndUseConfig(InjectedScript.SPEECH_SYNTHESIS_GETVOICES, { voices });

  const frame = data.windowFraming;
  const viewport = required(emulationProfile.viewport, 'viewport');
  const { screenWidth, screenHeight, screenAvailWidth, screenAvailHeight } = viewport;
  domOverrides.addOverrideAndUseConfig(InjectedScript.WINDOW_SCREEN, {
    unAvailHeight:
      screenHeight !== undefined && screenAvailHeight !== undefined
        ? screenHeight - screenAvailHeight
        : frame.screenGapTop + frame.screenGapBottom,
    unAvailWidth:
      screenWidth !== undefined && screenAvailWidth !== undefined
        ? screenWidth - screenAvailWidth
        : frame.screenGapLeft + frame.screenGapRight,
    availTop: viewport.screenAvailTop ?? frame.screenGapTop,
    availLeft: viewport.screenAvailLeft ?? frame.screenGapLeft,
    colorDepth: viewport.colorDepth ?? frame.colorDepth,
  });

  // Chrome doesn't report an error whose default is prevented, so not in a session that asks for page errors
  if (emulationProfile.options?.pageErrors !== true) {
    domOverrides.addOverrideAndUseConfig(
      InjectedScript.UNHANDLED_ERRORS_AND_REJECTIONS,
      { preventDefaultUncaughtError: true, preventDefaultUnhandledRejection: true },
      { registerWorkerOverride: true },
    );
  }

  domOverrides.addOverrideAndUseConfig(
    InjectedScript.WEBGL_RENDERING_CONTEXT_PROTOTYPE_GETPARAMETERS,
    {
      parameters: deviceProfile.webGlParameters ?? {},
      webGl2Parameters: deviceProfile.webGl2Parameters,
      extensions: deviceProfile.webGlExtensions,
      webGl2Extensions: deviceProfile.webGl2Extensions,
      shaderPrecisionFormats: deviceProfile.webGlShaderPrecisionFormats,
    },
    { registerWorkerOverride: true },
  );

  return domOverrides;
}

// a script's config can be its arguments instead of on or off
function hasArguments(scriptConfig: unknown): boolean {
  return !!scriptConfig && typeof scriptConfig === 'object';
}

// configure() and configureDeviceProfile fill these in before the first page
function required<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new Error(`The emulation profile has no ${name}`);
  return value;
}

/**
 * Chrome before 139 can't take formFactors in Emulation.setUserAgentOverride, and reports an empty
 * list instead of real Chrome's ["Desktop"]. Those versions get navigator.userAgentData from the
 * injected script, from the same values.
 */
export function canDevtoolsSetEveryClientHint(
  emulationProfile: IResolvedEmulationProfile,
): boolean {
  const major = Number.parseInt(emulationProfile.browserEngine?.fullVersion?.split('.')[0], 10);
  return !Number.isFinite(major) || major >= 139;
}

/**
 * Chrome before 158 runs a shared worker built from a blob: URL before Hero's DevTools commands reach it (measured
 * on Chrome 130 and 135; a line-0 breakpoint doesn't hold it either). Chrome 158 holds it until
 * Runtime.runIfWaitingForDebugger, so the page needs no SharedWorker wrapper, which a page can notice (#182).
 */
export function needsSharedWorkerBlobWrapper(emulationProfile: IResolvedEmulationProfile): boolean {
  const major = Number.parseInt(emulationProfile.browserEngine?.fullVersion?.split('.')[0], 10);
  return Number.isFinite(major) && major < 158;
}

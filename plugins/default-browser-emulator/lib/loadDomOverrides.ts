import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import IBrowserData from '../interfaces/IBrowserData';
import IUserAgentData from '../interfaces/IUserAgentData';
import DomOverridesBuilder from './DomOverridesBuilder';
import { canDevtoolsOverrideNetworkState } from './helpers/setNativeDeviceOverrides';
import { memorySizeBuckets, needsHeapSizeLimitPatch } from './Devices';
import {
  shouldEnableLinuxFlaggedFeatures,
  splitPolyfillForNativeFeatures,
} from './helpers/linuxFlaggedFeatures';
import IBrowserEmulatorConfig, { InjectedScript } from '../interfaces/IBrowserEmulatorConfig';

export default function loadDomOverrides(
  config: IBrowserEmulatorConfig,
  emulationProfile: IEmulationProfile,
  data: IBrowserData,
  userAgentData: IUserAgentData,
): DomOverridesBuilder {
  const domOverrides = new DomOverridesBuilder(config);

  const deviceProfile = emulationProfile.deviceProfile;
  const isHeadless =
    emulationProfile.browserEngine.isHeaded !== true &&
    emulationProfile.browserEngine.isHeadlessNew !== true;

  const locale = emulationProfile.locale;
  const voices = data.speech.voices?.map(x => {
    x.default = locale.includes(x.lang);
    return x;
  });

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

  domOverrides.addOverrideAndUseConfig(InjectedScript.JSON_STRINGIFY, undefined, {
    registerWorkerOverride: true,
  });

  domOverrides.addOverrideAndUseConfig(InjectedScript.MEDIA_DEVICES_PROTOTYPE_ENUMERATE_DEVICES, {
    groupId: deviceProfile.videoDevice?.groupId,
    deviceId: deviceProfile.videoDevice?.deviceId,
  });

  domOverrides.addOverrideAndUseConfig(
    InjectedScript.NAVIGATOR,
    {
      userAgentString: emulationProfile.userAgentOption.string,
      platform: emulationProfile.windowNavigatorPlatform,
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
      memory: deviceProfile.deviceMemory,
      storageTib: deviceProfile.deviceStorageTib,
      maxHeapSize: deviceProfile.maxHeapSize,
      heapSizeBuckets: memorySizeBuckets(),
      patchHeapSizeLimit: needsHeapSizeLimitPatch(
        deviceProfile.maxHeapSize,
        Number.parseInt(emulationProfile.browserEngine?.fullVersion?.split('.')[0], 10),
      ),
    },
    { registerWorkerOverride: true },
  );

  // Chrome sets navigator.hardwareConcurrency itself in pages, frames and workers (lib/helpers/
  // setNativeDeviceOverrides, #46), except in a frame that was removed from its page: there its navigator reports
  // the host's cores. Pages keep the script for that case; workers have no detached frames and don't need it.
  domOverrides.addOverrideAndUseConfig(InjectedScript.NAVIGATOR_HARDWARE_CONCURRENCY, {
    concurrency: deviceProfile.hardwareConcurrency,
  });

  if (Number(emulationProfile.browserEngine.fullVersion.split('.')[0]) >= 109) {
    domOverrides.addOverrideAndUseConfig(InjectedScript.PERFORMANCE, undefined);
  }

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

  domOverrides.addOverrideAndUseConfig(InjectedScript.SHAREDWORKER_PROTOTYPE, undefined, {
    registerWorkerOverride: true,
  });

  domOverrides.addOverrideAndUseConfig(InjectedScript.SPEECH_SYNTHESIS_GETVOICES, { voices });

  const frame = data.windowFraming;
  const { viewport } = emulationProfile;
  const hasAvailableArea =
    viewport.screenAvailWidth !== undefined && viewport.screenAvailHeight !== undefined;
  domOverrides.addOverrideAndUseConfig(InjectedScript.WINDOW_SCREEN, {
    unAvailHeight: hasAvailableArea
      ? viewport.screenHeight - viewport.screenAvailHeight
      : frame.screenGapTop + frame.screenGapBottom,
    unAvailWidth: hasAvailableArea
      ? viewport.screenWidth - viewport.screenAvailWidth
      : frame.screenGapLeft + frame.screenGapRight,
    availTop: viewport.screenAvailTop ?? frame.screenGapTop,
    availLeft: viewport.screenAvailLeft ?? frame.screenGapLeft,
    colorDepth: viewport.colorDepth ?? frame.colorDepth,
  });

  domOverrides.addOverrideAndUseConfig(
    InjectedScript.UNHANDLED_ERRORS_AND_REJECTIONS,
    { preventDefaultUncaughtError: true, preventDefaultUnhandledRejection: true },
    { registerWorkerOverride: true },
  );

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

/**
 * Chrome before 139 can't take formFactors in Emulation.setUserAgentOverride, and reports an empty
 * list instead of real Chrome's ["Desktop"]. Those versions get navigator.userAgentData from the
 * injected script, from the same values.
 */
export function canDevtoolsSetEveryClientHint(emulationProfile: IEmulationProfile): boolean {
  const major = Number.parseInt(emulationProfile.browserEngine?.fullVersion?.split('.')[0], 10);
  return !Number.isFinite(major) || major >= 139;
}

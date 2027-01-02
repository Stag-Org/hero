"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.removedPageMeasurableFlags = void 0;
exports.configureBrowserLaunchArgs = configureBrowserLaunchArgs;
const Viewports_1 = require("../Viewports");
const linuxFlaggedFeatures_1 = require("./linuxFlaggedFeatures");
/**
 * Flags Hero no longer passes because a page can measure what they change (#39). A real person's Chrome starts with
 * none of them. A plugin that needs one back can push it to `browser.engine.launchArguments` in `onNewBrowser`.
 */
exports.removedPageMeasurableFlags = [
    '--allow-running-insecure-content', // an http script on an https page runs
    '--disable-background-timer-throttling', // timers in hidden tabs keep full speed
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-client-side-phishing-detection',
    '--disable-default-apps',
    '--disable-extensions', // Chrome's component extensions are missing
    '--disable-ipc-flooding-protection', // rapid history.pushState calls are not throttled
    '--force-color-profile=srgb', // colour gamut and canvas colours pinned to sRGB
    '--hide-scrollbars', // scrollbars take no space (now hidden per page, only for macOS profiles)
    '--metrics-recording-only',
    '--disable-features=LazyFrameLoading', // lazy iframes load at once
    '--disable-features=PaintHolding', // first-paint timing after navigation
    '--disable-features=MediaRouter',
];
function configureBrowserLaunchArgs(engine, options) {
    engine.launchArguments.push('--disable-breakpad', // Disable crashdump collection (reporting is already disabled in Chromium)
    '--disable-domain-reliability', // Disables Domain Reliability Monitoring, which tracks whether the browser has difficulty contacting Google-owned sites and uploads reports to Google.
    '--disable-dev-shm-usage', // https://github.com/GoogleChrome/puppeteer/issues/1834
    '--disable-features=DestroyProfileOnBrowserClose', // Disable the feature of: Destroy profiles when their last browser window is closed, instead of when the browser exits.
    '--disable-features=AvoidUnnecessaryBeforeUnloadCheckSync', // allow about:blank nav - If enabled, this feature results in the browser process only asking the renderer process to run beforeunload handlers if it knows such handlers are registered. With kAvoidUnnecessaryBeforeUnloadCheckSync, content does not report a beforeunload handler is present. A ramification of this is navigations that would normally check beforeunload handlers before continuing will not, and navigation will synchronously continue.
    '--disable-features=GlobalMediaControls', // Hide toolbar button that opens dialog for controlling media sessions.
    '--disable-features=DialMediaRouteProvider', // don't lookup local area casting options)
    '--disable-features=OptimizationHints', // Disable the Chrome Optimization Guide and networking with its service API
    '--disable-features=AutofillServerCommunication', //  Disables autofill server communication
    '--disable-features=AimEnabled', // Disable ai search assist eligibility (this causes unexpected internal network traffic otherwise: "https://www.google.com/async/folae?async=_fmt:pb")
    '--disable-blink-features=AutomationControlled', '--disable-hang-monitor', '--disable-prompt-on-repost', // Reloading a page that came from a POST normally prompts the user.
    '--disable-sync', // Disable syncing to a Google account
    '--no-service-autorun', // Disables the service process from adding itself as an autorun process. This does not delete existing autorun registrations, it just prevents the service from registering a new one.
    '--use-fake-device-for-media-stream', '--disable-search-engine-choice-screen', // Disable the default search engine prompt
    '--no-default-browser-check', //  Disable the default browser check, do not prompt to set it as such
    '--no-first-run', // Skip first run wizards
    // '--enable-automation', BAB - disable because adds infobar, stops auto-reload on network errors (using other flags)
    '--enable-auto-reload', // Enable auto-reload of error pages.
    '--password-store=basic', // Avoid potential instability of using Gnome Keyring or KDE wallet.
    `--window-size=${Viewports_1.defaultScreen.width},${Viewports_1.defaultScreen.height}`, 
    // don't leak private ip
    '--force-webrtc-ip-handling-policy=default_public_interface_only', '--no-startup-window');
    // Web APIs Chrome ships on Windows and macOS but flags off on Linux, so pages get Chrome's own (#98)
    // (not in native mode: a Linux machine's Chrome has them off)
    if ((0, linuxFlaggedFeatures_1.shouldEnableLinuxFlaggedFeatures)() &&
        (options.emulation ?? process.env.ULX_EMULATION) !== 'native') {
        engine.launchArguments.push((0, linuxFlaggedFeatures_1.linuxFlaggedFeaturesLaunchArg)());
    }
    // headed: a window on the current display; virtual: headed on Hero's Xvfb display, which nobody watches
    const isHeaded = engine.isHeaded ?? options.showChrome === true;
    const isOnScreen = isHeaded && engine.isVirtualDisplay !== true;
    if (isOnScreen) {
        if (options.showDevtools)
            engine.launchArguments.push('--auto-open-devtools-for-tabs');
    }
    else {
        engine.launchArguments.push('--mute-audio');
    }
    if (!isHeaded) {
        engine.launchArguments.push('--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4');
    }
    if (options.disableGpu === true) {
        engine.launchArguments.push('--disable-gpu', '--disable-software-rasterizer');
        const idx = engine.launchArguments.indexOf('--use-gl=any');
        if (idx >= 0)
            engine.launchArguments.splice(idx, 1);
    }
}
//# sourceMappingURL=configureBrowserLaunchArgs.js.map
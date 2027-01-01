import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
/**
 * Flags Hero no longer passes because a page can measure what they change (#39). A real person's Chrome starts with
 * none of them. A plugin that needs one back can push it to `browser.engine.launchArguments` in `onNewBrowser`.
 */
export declare const removedPageMeasurableFlags: string[];
export declare function configureBrowserLaunchArgs(engine: IBrowserEngine, options: {
    showChrome?: boolean;
    disableGpu?: boolean;
    showDevtools?: boolean;
    emulation?: 'device' | 'native';
}): void;

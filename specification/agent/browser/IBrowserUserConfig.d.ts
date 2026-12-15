export default interface IBrowserUserConfig {
    proxyPort?: number;
    /**
     * Show Chrome's window on the current display. The same as `displayMode: 'headed'`.
     */
    showChrome?: boolean;
    /**
     * - headless (default): Chrome's new headless mode, no window.
     * - headed: a Chrome window on the current display (needs one, eg a desktop).
     * - virtual: headed Chrome on an Xvfb display that Hero starts and stops (Linux; needs Xvfb).
     */
    displayMode?: 'headless' | 'headed' | 'virtual';
    showDevtools?: boolean;
    disableGpu?: boolean;
    disableIncognito?: boolean;
    disableMitm?: boolean;
    noChromeSandbox?: boolean;
    useRemoteDebuggingPort?: boolean;
}

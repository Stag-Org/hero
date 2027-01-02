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
    /**
     * - device (default): emulate a Windows or macOS device chosen by the user agent selector.
     * - native: be the machine Hero runs on, with the Chrome that runs: no injected scripts and no device overrides
     *   (headless Chrome's "HeadlessChrome" token is still replaced). Also set by ULX_EMULATION=native.
     */
    emulation?: 'device' | 'native';
    showDevtools?: boolean;
    disableGpu?: boolean;
    disableIncognito?: boolean;
    disableMitm?: boolean;
    noChromeSandbox?: boolean;
    useRemoteDebuggingPort?: boolean;
    /**
     * Absolute paths of unpacked Chrome extensions (folders with a manifest.json) to load into the browser. Sessions
     * with extensions get a browser shared only with sessions that ask for the same extensions.
     */
    extensions?: string[];
    /**
     * Let another CDP client (Patchright, Puppeteer) drive this session's browser through a debugging
     * port on 127.0.0.1 (see `hero.getCdpEndpoint()`). The session gets a browser of its own and runs in
     * Chrome's default context.
     */
    allowExternalDriver?: boolean;
    /**
     * Record the uncaught errors and unhandled rejections of each page and its workers in the session's page logs. Off
     * by default. Turning it on can get a session detected: it switches on Chrome's Runtime domain, which a page can
     * notice, and the default browser emulator stops hiding its own errors from the page.
     */
    pageErrors?: boolean;
}

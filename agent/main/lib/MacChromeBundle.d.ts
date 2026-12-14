import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
export declare const heroChromeBundleId = "org.ulixee.chrome";
export declare class ChromeVersionMismatchError extends Error {
    constructor(appPath: string, expectedVersion: string, actualVersion: string);
}
/**
 * Gives a Chrome that Hero downloaded on macOS its own bundle ID, so that GoogleUpdater doesn't treat it as the Google
 * Chrome installed on the Mac. Does nothing on other platforms or for a Chrome that Hero didn't download.
 */
export declare function prepareMacChromeBundle(engine: IBrowserEngine): Promise<void>;
/**
 * Changes the bundle ID of the Chrome app at appPath from Google's to Hero's and re-signs it ad hoc, if that hasn't
 * been done yet. Safe to call from several processes at once.
 */
export declare function ensureChromeBundleId(appPath: string, expectedVersion: string): Promise<void>;
export declare function getAppBundlePath(executablePath: string): string | null;

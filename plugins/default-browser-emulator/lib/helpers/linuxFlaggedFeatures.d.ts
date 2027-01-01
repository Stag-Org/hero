import { IDataDomPolyfill } from '../../interfaces/IBrowserData';
/**
 * Web APIs that Chrome ships on Windows and macOS but keeps behind a runtime flag on Linux (#98).
 *
 * The emulator used to add them to Linux pages as JavaScript polyfills, which a page can tell from Chrome's own
 * functions (`class extends`, prototype cycles). On a Linux host Hero now starts Chrome with these features turned
 * on, so the page gets Chrome's real interfaces, in the same order as on Windows and macOS. A profile that lacks one
 * gets Chrome's deleted instead.
 *
 * Only features Chrome exposes to pages alone, not to workers, belong here. Launch flags are per browser, and one
 * browser serves sessions of several operating systems, so a feature that one of them lacks has to be deleted, but
 * in a worker Chrome installs flagged interfaces after the emulator's script has run. BarcodeDetector (macOS only,
 * and exposed in workers too) stays a polyfill for that reason.
 */
export declare const linuxFlaggedFeatures: {
    feature: string;
    globals: string[];
    navigator: string[];
}[];
export declare function shouldEnableLinuxFlaggedFeatures(platform?: string): boolean;
export declare function linuxFlaggedFeaturesLaunchArg(): string;
export interface INativeFeaturesArgs {
    deleteGlobals: string[];
    deleteFromNavigator: string[];
}
/**
 * Splits the profile's polyfill for a Chrome that has the flagged features natively: the polyfill without what
 * Chrome now provides, and the features the profile doesn't have, for the native-features script to delete.
 * Returns new arrays: the loaded data is shared between sessions.
 */
export declare function splitPolyfillForNativeFeatures(polyfill: IDataDomPolyfill): {
    polyfill: IDataDomPolyfill;
    nativeFeatures: INativeFeaturesArgs;
};

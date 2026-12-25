export declare const chromePackageScope = "@stag-org";
export declare function toBrowserId(packageNameOrId: string): string;
/**
 * Resolves a Chrome package from this package, then from the app (#59). The emulator declares the default Chrome;
 * another version is a dependency of the app, which an isolated install (pnpm) does not make visible from here.
 */
export declare function resolveChromePackage(packageName: string): string;
/**
 * Loads the installed Chrome package class for a browser id like "chrome-159-0". Returns null when it isn't
 * installed.
 */
export declare function requireChromePackage(browserId: string): any;

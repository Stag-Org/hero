export declare const chromePackageScope = "@stag-org";
export declare function toBrowserId(packageNameOrId: string): string;
/**
 * Loads the installed Chrome package class for a browser id like "chrome-159-0". Returns null when it isn't
 * installed.
 */
export declare function requireChromePackage(browserId: string): any;

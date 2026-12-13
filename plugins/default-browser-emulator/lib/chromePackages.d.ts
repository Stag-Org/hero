export declare const chromePackageScopes: string[];
export declare function toBrowserId(packageNameOrId: string): string;
/**
 * Loads the installed Chrome package class for a browser id like "chrome-159-0", trying
 * @stag-org/ before @ulixee/. Returns null when neither is installed.
 */
export declare function requireChromePackage(browserId: string): any;

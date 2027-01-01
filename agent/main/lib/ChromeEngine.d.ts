import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import ChromeApp from '@stag-org/chrome-app';
export declare const chromePackageScope = "@stag-org";
export default class ChromeEngine implements IBrowserEngine {
    readonly source: ChromeApp;
    static defaultPackageName: string;
    name: string;
    fullVersion: string;
    executablePath: string;
    executablePathEnvVar: string;
    readonly launchArguments: string[];
    isInstalled: boolean;
    userDataDir?: string;
    doesBrowserAnimateScrolling: boolean;
    isHeaded?: boolean;
    constructor(source: ChromeApp);
    verifyLaunchable(): Promise<any>;
    /**
     * The package name for a browser id such as "chrome-159-0" (or "@stag-org/chrome-159-0").
     */
    static resolvePackageName(browserId: string | undefined): string;
    static fromPackageName(npmPackage: string): ChromeEngine;
    static default(): ChromeEngine;
}

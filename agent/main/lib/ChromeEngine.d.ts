import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import ChromeApp from '@stag-org/chrome-app';
export declare const chromePackageScopes: string[];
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
     * Returns the installed package name for a browser id such as "chrome-159-0", trying
     * @stag-org/ before @ulixee/. Returns the @stag-org/ name when neither is installed.
     */
    static resolvePackageName(browserId: string | undefined): string;
    /**
     * True for a Chrome package instance (a ChromeApp). Checks the shape rather than instanceof,
     * because @ulixee/chrome-N-0 packages extend @ulixee/chrome-app, not @stag-org/chrome-app.
     */
    static isChromeApp(engine: any): engine is ChromeApp;
    static fromPackageName(npmPackage: string): ChromeEngine;
    static default(): ChromeEngine;
}

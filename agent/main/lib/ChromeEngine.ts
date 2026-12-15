import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import ChromeApp from '@stag-org/chrome-app';
import { existsAsync } from '@stag-org/chrome-app/lib/dirUtils';
import env from '../env';

// Chrome packages are published as @stag-org/chrome-N-0 (Stag-Org/chrome-versions). Ulixee's
// @ulixee/chrome-N-0 packages (up to Chrome 144) are still accepted for older versions.
export const chromePackageScopes = ['@stag-org', '@ulixee'];

export default class ChromeEngine implements IBrowserEngine {
  public static defaultPackageName = ChromeEngine.resolvePackageName(env.defaultChromeId);

  public name = 'chrome';
  public fullVersion: string;
  public executablePath: string;
  public executablePathEnvVar: string;
  public readonly launchArguments: string[] = [];
  public isInstalled: boolean;
  public userDataDir?: string;
  public doesBrowserAnimateScrolling = false;
  public isHeaded?: boolean;

  constructor(readonly source: ChromeApp) {
    this.doesBrowserAnimateScrolling = false;
    this.isInstalled = source.isInstalled;
    this.fullVersion = source.fullVersion;
    this.executablePath = source.executablePath;
    this.executablePathEnvVar = source.executablePathEnvVar;
    if (source.launchArgs) this.launchArguments = [...source.launchArgs];
  }

  async verifyLaunchable(): Promise<any> {
    if (!(await existsAsync(this.executablePath))) {
      let remedyMessage = `No executable exists at "${this.executablePath}"`;

      const isCustomInstall = this.executablePathEnvVar && process.env[this.executablePathEnvVar];
      if (!isCustomInstall) {
        remedyMessage = `Please re-install the browser engine:
-------------------------------------------------
-------------- NPM INSTALL ----------------------
-------------------------------------------------

 npm install @stag-org/chrome-${this.fullVersion.split('.').slice(0, 2).join('-')}

-------------------------------------------------
`;
      }
      throw new Error(`Failed to launch ${this.name} ${this.fullVersion}:

${remedyMessage}`);
    }
    // exists, validate that host requirements exist
    await this.source.validateHostRequirements();
  }

  /**
   * Returns the installed package name for a browser id such as "chrome-159-0", trying
   * @stag-org/ before @ulixee/. Returns the @stag-org/ name when neither is installed.
   */
  static resolvePackageName(browserId: string | undefined): string {
    const id = browserId?.replace(/^@(stag-org|ulixee)\//, '');
    for (const scope of chromePackageScopes) {
      try {
        require.resolve(`${scope}/${id}`);
        return `${scope}/${id}`;
      } catch {
        // try the next scope
      }
    }
    return `${chromePackageScopes[0]}/${id}`;
  }

  /**
   * True for a Chrome package instance (a ChromeApp). Checks the shape rather than instanceof,
   * because @ulixee/chrome-N-0 packages extend @ulixee/chrome-app, not @stag-org/chrome-app.
   */
  static isChromeApp(engine: any): engine is ChromeApp {
    if (!engine || engine instanceof ChromeEngine) return false;
    if (engine instanceof ChromeApp) return true;
    return (
      typeof engine.osPlatformName === 'string' &&
      typeof engine.executablePath === 'string' &&
      typeof engine.validateHostRequirements === 'function'
    );
  }

  static fromPackageName(npmPackage: string): ChromeEngine {
    // eslint-disable-next-line import/no-dynamic-require
    const Chrome = require(npmPackage) as any;
    const engine = new Chrome();
    return new ChromeEngine(engine);
  }

  static default(): ChromeEngine {
    // eslint-disable-next-line import/no-dynamic-require
    const Chrome = require(this.defaultPackageName) as any;
    const engine = new Chrome();
    return new ChromeEngine(engine);
  }

}

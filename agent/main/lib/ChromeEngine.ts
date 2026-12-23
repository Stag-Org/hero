import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import ChromeApp from '@stag-org/chrome-app';
import { existsAsync } from '@stag-org/chrome-app/lib/dirUtils';
import env from '../env';

// Chrome packages are @stag-org/chrome-N-0, published from Stag-Org/chrome-versions
export const chromePackageScope = '@stag-org';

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
-------------- PNPM ADD -------------------------
-------------------------------------------------

 pnpm add @stag-org/chrome-${this.fullVersion.split('.').slice(0, 2).join('-')}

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
   * The package name for a browser id such as "chrome-159-0" (or "@stag-org/chrome-159-0").
   */
  static resolvePackageName(browserId: string | undefined): string {
    return `${chromePackageScope}/${browserId?.replace(/^@stag-org\//, '')}`;
  }

  static fromPackageName(npmPackage: string): ChromeEngine {
    // eslint-disable-next-line import/no-dynamic-require
    const Chrome = require(resolveFromHereOrApp(npmPackage)) as any;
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

// A Chrome version other than the default is a dependency of the app, which an isolated install (pnpm) does not
// make visible from this package (#59)
function resolveFromHereOrApp(packageName: string): string {
  try {
    return require.resolve(packageName);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND') throw error;
    const appDirs = [require.main?.path, process.cwd()].filter(Boolean) as string[];
    try {
      return require.resolve(packageName, { paths: appDirs });
    } catch {
      throw error;
    }
  }
}

import { existsSync } from 'fs';
import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import IBrowserEngineOption from '@stag-org/unblocked-specification/agent/browser/IBrowserEngineOption';
import ChromeApp from '@stag-org/chrome-app';
import { requireChromePackage } from './chromePackages';
import BrowserEngineOptions from './BrowserEngineOptions';

export default class BrowserEngine implements IBrowserEngine {
  public name: string;
  public fullVersion: string;
  public executablePath: string;
  public executablePathEnvVar: string;
  public userDataDir?: string;

  public readonly launchArguments: string[] = [];

  public isHeaded?: boolean;
  public isInstalled: boolean;
  public doesBrowserAnimateScrolling = false;

  private engineOption: IBrowserEngineOption;
  private readonly engineFetcher: ChromeApp;

  constructor(browserEngineOption: IBrowserEngineOption) {
    // figure out which one is closest to installed?
    this.engineFetcher = this.loadEngineFetcher(browserEngineOption);
    if (this.engineFetcher.launchArgs?.length) {
      this.launchArguments.push(...this.engineFetcher.launchArgs);
    }
    this.engineOption = browserEngineOption;
    this.name = browserEngineOption.name;
    this.fullVersion = this.engineFetcher.fullVersion;

    // changes at version 90
    this.doesBrowserAnimateScrolling = browserEngineOption.majorVersion > 90;
    this.executablePath = this.engineFetcher.executablePath;
    this.executablePathEnvVar = this.engineFetcher.executablePathEnvVar;
    this.isInstalled = this.engineFetcher.isInstalled;
  }

  public async verifyLaunchable(): Promise<void> {
    if (!existsSync(this.executablePath)) {
      let remedyMessage = `No executable exists at "${this.executablePath}"`;

      const isCustomInstall = this.executablePathEnvVar && process.env[this.executablePathEnvVar];
      if (!isCustomInstall) {
        remedyMessage = `Please re-install the browser engine:
-------------------------------------------------
-------------- NPM INSTALL ----------------------
-------------------------------------------------

 npm install @stag-org/${this.engineOption.id}

-------------------------------------------------
`;
      }
      throw new Error(`Failed to launch ${this.name} ${this.fullVersion}:

${remedyMessage}`);
    }
    // exists, validate that host requirements exist
    await this.engineFetcher.validateHostRequirements();
  }

  private loadEngineFetcher(option: IBrowserEngineOption): ChromeApp {
    if (option.name !== 'chrome') {
      throw new Error(`Invalid browser engine requested ${option.name}`);
    }
    try {
      const ChromeAtMajorVersion = requireChromePackage(option.id);
      if (ChromeAtMajorVersion) return new ChromeAtMajorVersion();
    } catch (err) {
      /* no op */
    }
    const fullVersion = BrowserEngineOptions.latestFullVersion(option);
    return new ChromeApp(fullVersion);
  }
}

import ChromeApp from '@stag-org/chrome-app';
import IBrowserEngineOption from '@stag-org/unblocked-specification/agent/browser/IBrowserEngineOption';
import { IVersion } from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import DataLoader from './DataLoader';
import { requireChromePackage, toBrowserId } from './chromePackages';

type IBrowserEngineOptionAndVersion = IBrowserEngineOption & { version: IVersion };

export default class BrowserEngineOptions {
  // undefined when no Chrome with emulator data is installed
  public readonly default: IBrowserEngineOptionAndVersion | undefined;
  public readonly installedOptions: IBrowserEngineOptionAndVersion[] = [];

  private browserIdsNeedingDataFiles = new Set<string>();

  constructor(
    private dataLoader: DataLoader,
    defaultBrowserId: string | undefined,
  ) {
    this.checkForInstalled();
    this.default = this.installedOptions[0];
    if (defaultBrowserId) {
      const id = toBrowserId(defaultBrowserId);
      this.default = this.installedOptions.find(x => x.id === id);
      if (!this.default) {
        if (this.browserIdsNeedingDataFiles.has(id) || this.getInstalled(id)) {
          throw new Error(
            `The Default Browser Engine specified in your environment does not have Emulation Data Files installed.:\n\n
            
----------- update to the latest data files using ----------
        
         pnpm exec update-unblocked-emulators
        
------------------------------------------------------------`,
          );
        }
        throw new Error(`The Default Browser Engine specified in your environment is not installed\n\n
-------- reinstall the browser in your working directory -------
        
                pnpm add @stag-org/${id}
        
----------------------------------------------------------------
      `);
      }
    }
  }

  private getInstalled(browserId: string): ChromeApp | null {
    try {
      const ChromeVersion = requireChromePackage(browserId);
      return ChromeVersion ? new ChromeVersion() : null;
    } catch {
      return null;
    }
  }

  private checkForInstalled(): void {
    for (const engine of this.dataLoader.browserEngineOptions) {
      const ChromeVersion = this.getInstalled(engine.id);
      if (!ChromeVersion) continue;

      if (!this.dataLoader.isInstalledBrowser(`as-${engine.id}`)) {
        this.browserIdsNeedingDataFiles.add(engine.id);
        console.warn(`[@stag-org/hero] You have a Chrome Browser Engine installed without accompanying data files needed to emulate Operating Systems & Headed operation. 
          
You must install data files for "${engine.id}" to support emulating the browser.`);
        continue;
      }

      const [major, minor, build, patch] = ChromeVersion.fullVersion.split('.');
      this.installedOptions.push({
        ...engine,
        version: {
          minor,
          major,
          build,
          patch,
        },
      });
    }

    this.installedOptions.sort((a, b) => {
      return Number(b.version.major) - Number(a.version.major);
    });
  }

  public static latestFullVersion(option: IBrowserEngineOption): string {
    let platform = ChromeApp.getOsPlatformName() as keyof IBrowserEngineOption['stablePatchesByOs'];
    if (platform.startsWith('mac')) platform = 'mac';
    if (platform.startsWith('win')) platform = 'win';
    // arm64 Linux Chrome has the same versions as x86 Linux Chrome
    if (platform.startsWith('linux')) platform = 'linux';
    const { stablePatchesByOs } = option;
    // some releases have no stable patch recorded for a system: use the newest one of the others
    const latest =
      stablePatchesByOs[platform]?.[0] ?? Math.max(0, ...Object.values(stablePatchesByOs).flat());
    return `${option.majorVersion}.0.${option.buildVersion}.${latest}`;
  }
}

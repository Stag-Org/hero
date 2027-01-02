import ChromeApp from '@stag-org/chrome-app';
import BrowserEngineOptions from '../lib/BrowserEngineOptions';
import DataLoader from '../lib/DataLoader';
import { requireChromePackage } from '../lib/chromePackages';

const dataLoader = new DataLoader();

afterEach(() => {
  vi.restoreAllMocks();
});

test('an installed engine names the parts of its version as user agent options do', () => {
  const options = new BrowserEngineOptions(dataLoader, process.env.ULX_DEFAULT_BROWSER_ID);
  const { id, version } = options.default!;
  const ChromeVersion = requireChromePackage(id);
  const { major, minor, build, patch } = version;
  expect(`${major}.${minor}.${build}.${patch}`).toBe(new ChromeVersion().fullVersion);
});

describe('the version of an engine that is not installed', () => {
  const option = dataLoader.browserEngineOptions.find(x => x.id === 'chrome-158-0')!;

  test.each([
    ['mac_arm64', { mac: [5, 4], win: [7], linux: [9] }, 5],
    ['win64', { mac: [5, 4], win: [7], linux: [9] }, 7],
    // no stable patch is known for this machine's system
    ['mac_arm64', { mac: [], win: [], linux: [78, 50] }, 78],
    ['win64', { mac: [5, 4], win: [], linux: [9, 8] }, 9],
    ['linux', { mac: [], win: [], linux: [] }, 0],
  ])('on %s with patches %j', (platform, stablePatchesByOs, patch) => {
    vi.spyOn(ChromeApp, 'getOsPlatformName').mockReturnValue(platform as any);
    expect(BrowserEngineOptions.latestFullVersion({ ...option, stablePatchesByOs })).toBe(
      `158.0.${option.buildVersion}.${patch}`,
    );
  });
});

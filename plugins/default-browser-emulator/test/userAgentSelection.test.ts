import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import RealUserAgents from '@stag-org/real-user-agents';
import { emulatorDataDir } from '../paths';
import BrowserEngineOptions from '../lib/BrowserEngineOptions';
import DataLoader from '../lib/DataLoader';
import UserAgentOptions from '../lib/UserAgentOptions';
import UserAgentSelector from '../lib/UserAgentSelector';
import selectUserAgentOption from '../lib/helpers/selectUserAgentOption';

// the catalog with these Chromes installed, whichever Chrome the tests run on
function optionsWith(majors: number[], dataLoader = new DataLoader()): UserAgentOptions {
  const installedOptions = majors.map(x => ({ id: `chrome-${x}-0` }));
  return new UserAgentOptions(dataLoader, {
    installedOptions,
    default: installedOptions[0],
  } as BrowserEngineOptions);
}

const chrome158 = optionsWith([158]);

const windowsString = (version: string): string =>
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version} Safari/537.36`;
const macString = (osVersion: string, version: string): string =>
  `Mozilla/5.0 (Macintosh; Intel Mac OS X ${osVersion}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version} Safari/537.36`;

function selectMany(userAgent: string, options: UserAgentOptions): string[] {
  const selected = new Set<string>();
  for (let i = 0; i < 60; i += 1) {
    const { operatingSystemVersion: os } = selectUserAgentOption(userAgent, options);
    selected.add(os.major === '10' ? `${os.major}.${os.minor}` : os.major);
  }
  return [...selected];
}

describe('selectors', () => {
  const agents = RealUserAgents.all().filter(x =>
    ['chrome-148-0', 'chrome-158-0', 'chrome-159-0'].includes(x.browserId),
  );
  const majorsFor = (selector: string): number[] => {
    const { isMatch } = new UserAgentSelector(selector);
    return [...new Set(agents.filter(isMatch).map(x => x.browserBaseVersion[0]))].sort();
  };
  const systemsFor = (selector: string): string[] => {
    const { isMatch } = new UserAgentSelector(selector);
    return chrome158.installedOptions.filter(isMatch).map(x => x.operatingSystemId);
  };

  test.each([
    ['~ chrome >= 158 && chrome <= 158', [158]],
    ['~ chrome <= 158', [148, 158]],
    ['~ chrome > 158', [159]],
    ['~ chrome < 158', [148]],
    ['~ chrome = 158', [158]],
    ['~ chrome 158.x', [158]],
    ['~ chrome >= 158.*', [158, 159]],
    ['~ chrome', [148, 158, 159]],
  ])('%s selects Chrome %j', (selector, majors) => {
    expect(majorsFor(selector)).toEqual(majors);
  });

  test.each([
    ['~ mac 13.1', ['mac-os-13']],
    ['~ mac = 14.5', ['mac-os-14']],
    ['~ mac >= 15.6', ['mac-os-27', 'mac-os-26', 'mac-os-15']],
    ['~ mac os x 13', ['mac-os-13']],
    ['~ windows = 11', ['windows-11']],
    ['~ windows > 10', ['windows-11']],
    ['~ linux', []],
  ])('%s selects %j', (selector, systems) => {
    expect(systemsFor(selector)).toEqual(systems);
  });

  test('a minor version still tells macOS 10 releases and Windows 8 and 8.1 apart', () => {
    const systems = (selector: string): string[] => {
      const { isMatch } = new UserAgentSelector(selector);
      return [
        ...new Set(
          RealUserAgents.all()
            .filter(isMatch)
            .map(x => x.operatingSystemId),
        ),
      ];
    };
    expect(systems('~ mac 10.15')).toEqual(['mac-os-10-15']);
    expect(systems('~ windows = 8.1')).toEqual(['windows-8-1']);
  });

  test('a full Chrome version selects that stable patch', () => {
    for (let i = 0; i < 30; i += 1) {
      const option = selectUserAgentOption('~ chrome = 158.0.8127.108 & mac', chrome158);
      expect(option.browserVersion).toEqual({
        major: '158',
        minor: '0',
        build: '8127',
        patch: '108',
      });
      const newer = selectUserAgentOption('~ chrome >= 158.0.8127.109', chrome158);
      expect(newer.browserVersion.patch).toBe('109');
    }
    expect(() => selectUserAgentOption('~ chrome = 158.0.8127.1', chrome158)).toThrow(
      'No installed UserAgent',
    );
  });

  test.each([
    '~ chrome = 158 && >= 999',
    '~ >= 500000',
    '~ chrome != 158',
    '~ chrome >=',
    '~ chrome = 158 beta',
    '~ mac 13_1',
  ])('%s is rejected', selector => {
    expect(() => selectUserAgentOption(selector, chrome158)).toThrow("Can't read");
  });
});

describe('user agent strings', () => {
  test('a Windows string leaves later Windows 10 sessions alone', () => {
    const fromString = selectUserAgentOption(windowsString('158.0.0.0'), chrome158);
    expect(fromString.operatingSystemVersion.major).toBe('11');
    // the platform version belongs to the same Windows
    expect(Number(fromString.uaClientHintsPlatformVersion.split('.')[0])).toBeGreaterThanOrEqual(
      13,
    );

    const windows10 = selectUserAgentOption('~ windows = 10', chrome158);
    expect(windows10.operatingSystemVersion.major).toBe('10');
  });

  test('the build and patch keep their places', () => {
    const option = selectUserAgentOption(windowsString('158.0.8127.108'), chrome158);
    expect(option.browserVersion).toEqual({
      major: '158',
      minor: '0',
      build: '8127',
      patch: '108',
    });
  });

  test.each(['158.0.0.0', '158'])('a string with Chrome/%s gets a real full version', version => {
    const option = selectUserAgentOption(windowsString(version), chrome158);
    expect(option.string).toBe(windowsString(version));
    expect(option.browserVersion).toEqual({
      major: '158',
      minor: '0',
      build: '8127',
      patch: '108',
    });
  });

  test('runs on the closest operating system version', () => {
    expect(selectMany(macString('14_4_0', '120.0.0.0'), chrome158)).toEqual(['14']);
    // no data for it: the next newer one
    expect(selectMany(macString('12_1_0', '120.0.0.0'), chrome158)).toEqual(['13']);
    // nothing newer: the newest
    expect(selectMany(macString('99_0', '120.0.0.0'), chrome158)).toEqual(['27']);
  });

  test('compares the minor version of macOS 10', () => {
    const systems = RealUserAgents.where({ browserId: 'chrome-90-0' }).map(
      x => x.operatingSystemId,
    );
    expect(systems).toEqual(expect.arrayContaining(['mac-os-10-11', 'mac-os-10-14']));
    const dataLoader = new DataLoader();
    vi.spyOn(dataLoader, 'getBrowserOperatingSystemVersions').mockReturnValue(['10-11']);
    const chrome90 = optionsWith([90], dataLoader);
    expect(selectMany(macString('10_14_6', '70.0.3538.77'), chrome90)).toEqual(['10.14']);
  });
});

describe('emulator data', () => {
  let dataDir: string;
  beforeEach(() => {
    dataDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'emulator-data-'));
    Fs.copyFileSync(
      Path.join(emulatorDataDir, 'browserEngineOptions.json'),
      Path.join(dataDir, 'browserEngineOptions.json'),
    );
  });
  afterEach(() => {
    Fs.rmSync(dataDir, { recursive: true, force: true });
  });

  test('only operating systems with data are selected', () => {
    Fs.mkdirSync(Path.join(dataDir, 'as-chrome-158-0', 'as-windows-11'), { recursive: true });
    const dataLoader = new DataLoader(dataDir);
    const options = optionsWith([158], dataLoader);
    for (const agent of options.installedOptions) expect(agent.operatingSystemName).toBe('Windows');
    for (let i = 0; i < 30; i += 1) {
      expect(() => dataLoader.as(options.getDefaultAgentOption())).not.toThrow();
    }
    expect(() => selectUserAgentOption('~ mac = 14', options)).toThrow('No installed UserAgent');
  });

  test('a browser folder with no operating system is not installed data', () => {
    Fs.mkdirSync(Path.join(dataDir, 'as-chrome-158-0'), { recursive: true });
    const dataLoader = new DataLoader(dataDir);
    expect(dataLoader.isInstalledBrowser('chrome-158-0')).toBe(false);
    expect(dataLoader.isInstalledBrowser('as-chrome-158-0')).toBe(false);
  });
});

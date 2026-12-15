import IUserAgentOption from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import { defaultBrowserEngine } from '../index';
import DataLoader from '../lib/DataLoader';
import BrowserEngineOptions from '../lib/BrowserEngineOptions';
import UserAgentOptions from '../lib/UserAgentOptions';
import selectUserAgentOption from '../lib/helpers/selectUserAgentOption';
import buildUserAgentData, {
  choosePlatformVersion,
  isPlaceholderBrand,
  isRealPlatformVersion,
} from '../lib/helpers/buildUserAgentData';
import { clientHintHeaderValue } from '../lib/helpers/modifyHeaders';
import { canDevtoolsSetEveryClientHint } from '../lib/loadDomOverrides';

const dataLoader = new DataLoader();
const browserEngineOptions = new BrowserEngineOptions(
  dataLoader,
  process.env.ULX_DEFAULT_BROWSER_ID,
);
const userAgentOptions = new UserAgentOptions(dataLoader, browserEngineOptions);
const chromeMajor = Number(defaultBrowserEngine!.version.major);

const operatingSystemIds = [
  ...new Set(
    userAgentOptions.installedOptions
      .filter(x => x.browserId === defaultBrowserEngine!.id)
      .map(x => x.operatingSystemId),
  ),
].sort();

function selectorFor(osId: string): string {
  const [, name, version] = osId.match(/^(mac-os|windows)-(.+)$/)!;
  return `~ chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1} & ${
    name === 'mac-os' ? 'mac' : 'windows'
  } = ${version.replace(/-/g, '.')}`;
}

describe.each(operatingSystemIds)('client hints of %s', osId => {
  const userAgentOption = selectUserAgentOption(selectorFor(osId), userAgentOptions);
  const data = dataLoader.as(userAgentOption);
  const collected = data.userAgentHints?.jsHighEntropyHints;
  const userAgentData = buildUserAgentData(userAgentOption, data);

  test('are what real Chrome reported on this operating system', () => {
    expect(collected).toBeTruthy();
    expect(userAgentData!.architecture).toBe(collected!.architecture);
    expect(userAgentData!.bitness).toBe(collected!.bitness);
    expect(userAgentData!.model).toBe(collected!.model);
    expect(userAgentData!.mobile).toBe(collected!.mobile);
    expect(userAgentData!.wow64).toBe(collected!.wow64);
    expect(userAgentData!.platform).toBe(collected!.platform);
    expect(userAgentData!.brands).toEqual(collected!.brands);
    expect(userAgentData!.formFactors).toEqual(collected!.formFactors ?? ['Desktop']);
  });

  test('give every real brand the session full version, in the collected order', () => {
    const { browserVersion } = userAgentOption;
    const uaFullVersion = `${browserVersion.major}.0.${browserVersion.build}.${browserVersion.patch}`;
    expect(userAgentData!.uaFullVersion).toBe(uaFullVersion);
    expect(userAgentData!.fullVersionList.map(x => x.brand)).toEqual(
      collected!.fullVersionList!.map(x => x.brand),
    );
    for (const { brand, version } of userAgentData!.fullVersionList) {
      if (isPlaceholderBrand(brand)) {
        expect(version).toBe(collected!.fullVersionList!.find(x => x.brand === brand)!.version);
      } else {
        expect(`${brand} ${version}`).toBe(`${brand} ${uaFullVersion}`);
      }
    }
  });

  test('report a real platformVersion', () => {
    expect(isRealPlatformVersion(userAgentOption, userAgentData!.platformVersion)).toBe(true);
    if (osId.startsWith('windows')) {
      expect(userAgentData!.platformVersion).toBe(collected!.platformVersion);
    }
  });
});

describe('platformVersion', () => {
  const windows10 = {
    operatingSystemCleanName: 'windows',
    operatingSystemVersion: { major: '10' },
  } as IUserAgentOption;
  const windows11 = {
    operatingSystemCleanName: 'windows',
    operatingSystemVersion: { major: '11' },
  } as IUserAgentOption;
  const macOs26 = {
    operatingSystemCleanName: 'mac-os',
    operatingSystemVersion: { major: '26', patch: '1' },
  } as IUserAgentOption;
  const hints = (platformVersion: string): any => ({ jsHighEntropyHints: { platformVersion } });

  test('is within the range of the Windows release', () => {
    expect(isRealPlatformVersion(windows10, '10.0.0')).toBe(true);
    expect(isRealPlatformVersion(windows10, '12.0.0')).toBe(false);
    expect(isRealPlatformVersion(windows11, '19.0.0')).toBe(true);
    expect(isRealPlatformVersion(windows11, '10.0.0')).toBe(false);
    expect(isRealPlatformVersion(macOs26, '26')).toBe(false);
  });

  test('prefers the collected Windows release', () => {
    expect(
      choosePlatformVersion(
        { ...windows11, uaClientHintsPlatformVersion: '14.0.0' },
        hints('19.0.0'),
      ),
    ).toBe('19.0.0');
    // no collected data: the session's own value
    expect(
      choosePlatformVersion({ ...windows11, uaClientHintsPlatformVersion: '15.0.0' }, undefined),
    ).toBe('15.0.0');
  });

  test("keeps a real macOS release and replaces one that isn't", () => {
    expect(
      choosePlatformVersion(
        { ...macOs26, uaClientHintsPlatformVersion: '26.1.0' },
        hints('26.4.0'),
      ),
    ).toBe('26.1.0');
    expect(
      choosePlatformVersion({ ...macOs26, uaClientHintsPlatformVersion: '26' }, hints('26.4.0')),
    ).toBe('26.4.0');
    expect(
      choosePlatformVersion({ ...macOs26, uaClientHintsPlatformVersion: '26' }, undefined),
    ).toBe('26.0.0');
  });
});

test('client hint headers are written the way Chrome writes them', () => {
  const userAgentData = {
    brands: [
      { brand: 'Chromium', version: '158' },
      { brand: 'Not.A/Brand', version: '24' },
    ],
    fullVersionList: [
      { brand: 'Chromium', version: '158.0.8127.108' },
      { brand: 'Not.A/Brand', version: '24.0.0.0' },
    ],
    uaFullVersion: '158.0.8127.108',
    platform: 'Windows',
    platformVersion: '19.0.0',
    architecture: 'x86',
    bitness: '64',
    model: '',
    mobile: false,
    wow64: false,
    formFactors: ['Desktop'],
  };
  expect(clientHintHeaderValue('sec-ch-ua', userAgentData)).toBe(
    '"Chromium";v="158", "Not.A/Brand";v="24"',
  );
  expect(clientHintHeaderValue('sec-ch-ua-full-version-list', userAgentData)).toBe(
    '"Chromium";v="158.0.8127.108", "Not.A/Brand";v="24.0.0.0"',
  );
  expect(clientHintHeaderValue('sec-ch-ua-platform', userAgentData)).toBe('"Windows"');
  expect(clientHintHeaderValue('sec-ch-ua-platform-version', userAgentData)).toBe('"19.0.0"');
  expect(clientHintHeaderValue('sec-ch-ua-model', userAgentData)).toBe('""');
  expect(clientHintHeaderValue('sec-ch-ua-mobile', userAgentData)).toBe('?0');
  expect(clientHintHeaderValue('sec-ch-ua-wow64', userAgentData)).toBe('?0');
  expect(clientHintHeaderValue('sec-ch-ua-form-factors', userAgentData)).toBe('"Desktop"');
  expect(clientHintHeaderValue('accept', userAgentData)).toBeUndefined();
});

test('the injected script reports client hints only where the DevTools protocol cannot', () => {
  const engine = (fullVersion: string): any => ({ browserEngine: { fullVersion } });
  // formFactors joined Emulation.UserAgentMetadata in Chrome 139
  expect(canDevtoolsSetEveryClientHint(engine('130.0.6723.116'))).toBe(false);
  expect(canDevtoolsSetEveryClientHint(engine('138.0.7204.183'))).toBe(false);
  expect(canDevtoolsSetEveryClientHint(engine('139.0.7258.66'))).toBe(true);
  expect(canDevtoolsSetEveryClientHint(engine('158.0.8127.108'))).toBe(true);
});

"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const index_1 = require("../index");
const DataLoader_1 = require("../lib/DataLoader");
const BrowserEngineOptions_1 = require("../lib/BrowserEngineOptions");
const UserAgentOptions_1 = require("../lib/UserAgentOptions");
const selectUserAgentOption_1 = require("../lib/helpers/selectUserAgentOption");
const buildUserAgentData_1 = require("../lib/helpers/buildUserAgentData");
const modifyHeaders_1 = require("../lib/helpers/modifyHeaders");
const loadDomOverrides_1 = require("../lib/loadDomOverrides");
const dataLoader = new DataLoader_1.default();
const browserEngineOptions = new BrowserEngineOptions_1.default(dataLoader, process.env.ULX_DEFAULT_BROWSER_ID);
const userAgentOptions = new UserAgentOptions_1.default(dataLoader, browserEngineOptions);
const chromeMajor = Number(index_1.defaultBrowserEngine.version.major);
const operatingSystemIds = [
    ...new Set(userAgentOptions.installedOptions
        .filter(x => x.browserId === index_1.defaultBrowserEngine.id)
        .map(x => x.operatingSystemId)),
].sort();
function selectorFor(osId) {
    const [, name, version] = osId.match(/^(mac-os|windows)-(.+)$/);
    return `~ chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1} & ${name === 'mac-os' ? 'mac' : 'windows'} = ${version.replace(/-/g, '.')}`;
}
describe.each(operatingSystemIds)('client hints of %s', osId => {
    const userAgentOption = (0, selectUserAgentOption_1.default)(selectorFor(osId), userAgentOptions);
    const data = dataLoader.as(userAgentOption);
    const collected = data.userAgentHints?.jsHighEntropyHints;
    const userAgentData = (0, buildUserAgentData_1.default)(userAgentOption, data);
    test('are what real Chrome reported on this operating system', () => {
        expect(collected).toBeTruthy();
        expect(userAgentData.architecture).toBe(collected.architecture);
        expect(userAgentData.bitness).toBe(collected.bitness);
        expect(userAgentData.model).toBe(collected.model);
        expect(userAgentData.mobile).toBe(collected.mobile);
        expect(userAgentData.wow64).toBe(collected.wow64);
        expect(userAgentData.platform).toBe(collected.platform);
        expect(userAgentData.brands).toEqual(collected.brands);
        expect(userAgentData.formFactors).toEqual(collected.formFactors ?? ['Desktop']);
    });
    test('give every real brand the session full version, in the collected order', () => {
        const { browserVersion } = userAgentOption;
        const uaFullVersion = `${browserVersion.major}.0.${browserVersion.build}.${browserVersion.patch}`;
        expect(userAgentData.uaFullVersion).toBe(uaFullVersion);
        expect(userAgentData.fullVersionList.map(x => x.brand)).toEqual(collected.fullVersionList.map(x => x.brand));
        for (const { brand, version } of userAgentData.fullVersionList) {
            if ((0, buildUserAgentData_1.isPlaceholderBrand)(brand)) {
                expect(version).toBe(collected.fullVersionList.find(x => x.brand === brand).version);
            }
            else {
                expect(`${brand} ${version}`).toBe(`${brand} ${uaFullVersion}`);
            }
        }
    });
    test('report a real platformVersion', () => {
        expect((0, buildUserAgentData_1.isRealPlatformVersion)(userAgentOption, userAgentData.platformVersion)).toBe(true);
        if (osId.startsWith('windows')) {
            expect(userAgentData.platformVersion).toBe(collected.platformVersion);
        }
    });
});
describe('platformVersion', () => {
    const windows10 = {
        operatingSystemCleanName: 'windows',
        operatingSystemVersion: { major: '10' },
    };
    const windows11 = {
        operatingSystemCleanName: 'windows',
        operatingSystemVersion: { major: '11' },
    };
    const macOs26 = {
        operatingSystemCleanName: 'mac-os',
        operatingSystemVersion: { major: '26', patch: '1' },
    };
    const hints = (platformVersion) => ({ jsHighEntropyHints: { platformVersion } });
    test('is within the range of the Windows release', () => {
        expect((0, buildUserAgentData_1.isRealPlatformVersion)(windows10, '10.0.0')).toBe(true);
        expect((0, buildUserAgentData_1.isRealPlatformVersion)(windows10, '12.0.0')).toBe(false);
        expect((0, buildUserAgentData_1.isRealPlatformVersion)(windows11, '19.0.0')).toBe(true);
        expect((0, buildUserAgentData_1.isRealPlatformVersion)(windows11, '10.0.0')).toBe(false);
        expect((0, buildUserAgentData_1.isRealPlatformVersion)(macOs26, '26')).toBe(false);
    });
    test('prefers the collected Windows release', () => {
        expect((0, buildUserAgentData_1.choosePlatformVersion)({ ...windows11, uaClientHintsPlatformVersion: '14.0.0' }, hints('19.0.0'))).toBe('19.0.0');
        // no collected data: the session's own value
        expect((0, buildUserAgentData_1.choosePlatformVersion)({ ...windows11, uaClientHintsPlatformVersion: '15.0.0' }, undefined)).toBe('15.0.0');
    });
    test("keeps a real macOS release and replaces one that isn't", () => {
        expect((0, buildUserAgentData_1.choosePlatformVersion)({ ...macOs26, uaClientHintsPlatformVersion: '26.1.0' }, hints('26.4.0'))).toBe('26.1.0');
        expect((0, buildUserAgentData_1.choosePlatformVersion)({ ...macOs26, uaClientHintsPlatformVersion: '26' }, hints('26.4.0'))).toBe('26.4.0');
        expect((0, buildUserAgentData_1.choosePlatformVersion)({ ...macOs26, uaClientHintsPlatformVersion: '26' }, undefined)).toBe('26.0.0');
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
    expect((0, modifyHeaders_1.clientHintHeaderValue)('sec-ch-ua', userAgentData)).toBe('"Chromium";v="158", "Not.A/Brand";v="24"');
    expect((0, modifyHeaders_1.clientHintHeaderValue)('sec-ch-ua-full-version-list', userAgentData)).toBe('"Chromium";v="158.0.8127.108", "Not.A/Brand";v="24.0.0.0"');
    expect((0, modifyHeaders_1.clientHintHeaderValue)('sec-ch-ua-platform', userAgentData)).toBe('"Windows"');
    expect((0, modifyHeaders_1.clientHintHeaderValue)('sec-ch-ua-platform-version', userAgentData)).toBe('"19.0.0"');
    expect((0, modifyHeaders_1.clientHintHeaderValue)('sec-ch-ua-model', userAgentData)).toBe('""');
    expect((0, modifyHeaders_1.clientHintHeaderValue)('sec-ch-ua-mobile', userAgentData)).toBe('?0');
    expect((0, modifyHeaders_1.clientHintHeaderValue)('sec-ch-ua-wow64', userAgentData)).toBe('?0');
    expect((0, modifyHeaders_1.clientHintHeaderValue)('sec-ch-ua-form-factors', userAgentData)).toBe('"Desktop"');
    expect((0, modifyHeaders_1.clientHintHeaderValue)('accept', userAgentData)).toBeUndefined();
});
test('the injected script reports client hints only where the DevTools protocol cannot', () => {
    const engine = (fullVersion) => ({ browserEngine: { fullVersion } });
    // formFactors joined Emulation.UserAgentMetadata in Chrome 139
    expect((0, loadDomOverrides_1.canDevtoolsSetEveryClientHint)(engine('130.0.6723.116'))).toBe(false);
    expect((0, loadDomOverrides_1.canDevtoolsSetEveryClientHint)(engine('138.0.7204.183'))).toBe(false);
    expect((0, loadDomOverrides_1.canDevtoolsSetEveryClientHint)(engine('139.0.7258.66'))).toBe(true);
    expect((0, loadDomOverrides_1.canDevtoolsSetEveryClientHint)(engine('158.0.8127.108'))).toBe(true);
});
//# sourceMappingURL=userAgentData.test.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const http_ua_hints_1 = require("../plugins/http-ua-hints");
const CheckGenerator_1 = require("../plugins/http-ua-hints/lib/CheckGenerator");
const testPlugins_1 = require("./testPlugins");
const userAgentId = 'mac-os-26--chrome-158-0';
const userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
const brands = '"Chromium";v="158", "Not.A/Brand";v="24", "Google Chrome";v="158"';
const fullVersionList = '"Chromium";v="158.0.8127.109", "Not.A/Brand";v="24.0.0.0", "Google Chrome";v="158.0.8127.109"';
function request(resourceType, pathname, hints) {
    return {
        method: 'GET',
        protocol: 'https',
        domainType: 'MainDomain',
        resourceType,
        pathname,
        rawHeaders: [['User-Agent', userAgent], ...hints],
    };
}
const lowEntropy = [
    ['sec-ch-ua', brands],
    ['sec-ch-ua-mobile', '?0'],
    ['sec-ch-ua-platform', '"macOS"'],
];
const highEntropy = [
    ...lowEntropy,
    ['sec-ch-ua-full-version-list', fullVersionList],
    ['sec-ch-ua-platform-version', '"26.5.1"'],
    ['sec-ch-ua-arch', '"arm"'],
    ['sec-ch-ua-bitness', '"64"'],
    ['sec-ch-ua-model', '""'],
    ['sec-ch-ua-wow64', '?0'],
    ['sec-ch-ua-form-factors', '"Desktop"'],
    ['sec-ch-viewport-width', '1512'],
];
const reference = {
    userAgentId,
    data: {
        testedHeaders: [],
        headers: [
            request('Stylesheet', '/http-ua-hints/style.css', lowEntropy),
            request('Stylesheet', '/http-ua-hints/style.css', highEntropy),
            request('Document', '/http-ua-hints/save', highEntropy),
        ],
        jsHighEntropyHints: {
            architecture: 'arm',
            bitness: '64',
            brands: (0, CheckGenerator_1.parseBrandList)(brands),
            fullVersionList: (0, CheckGenerator_1.parseBrandList)(fullVersionList),
            formFactors: ['Desktop'],
            mobile: false,
            model: '',
            platform: 'macOS',
            platformVersion: '26.5.1',
            wow64: false,
        },
    },
};
test('hints that agree with the user agent and the script pass', () => {
    const paths = new CheckGenerator_1.default((0, testPlugins_1.clone)(reference)).checks.map(x => x.id);
    expect(paths).toEqual(expect.arrayContaining([
        'userAgent.brandVersion:BooleanCheck',
        'matchesJs:sec-ch-ua-full-version-list:BooleanCheck',
        'matchesJs:sec-ch-ua-form-factors:BooleanCheck',
        'js.formFactors:StringCheck',
    ]));
    expect((0, testPlugins_1.scoreAgainst)(http_ua_hints_1.default, 'http-ua-hints', [reference], reference)).toEqual([]);
});
test('a full version that differs from the script is flagged', () => {
    const tested = (0, testPlugins_1.clone)(reference);
    for (const page of tested.data.headers) {
        for (const header of page.rawHeaders) {
            if (header[0] === 'sec-ch-ua-full-version-list')
                header[1] = header[1].replace(/\.109/g, '.37');
        }
    }
    const flags = (0, testPlugins_1.scoreAgainst)(http_ua_hints_1.default, 'http-ua-hints', [reference], tested);
    expect(flags.map(x => x.checkId)).toEqual(['matchesJs:sec-ch-ua-full-version-list:BooleanCheck']);
});
test('a platform hint that contradicts the user agent is flagged', () => {
    const tested = (0, testPlugins_1.clone)(reference);
    for (const page of tested.data.headers) {
        for (const header of page.rawHeaders) {
            if (header[0] === 'sec-ch-ua-platform')
                header[1] = '"Windows"';
        }
    }
    tested.data.jsHighEntropyHints.platform = 'Windows';
    const flags = (0, testPlugins_1.scoreAgainst)(http_ua_hints_1.default, 'http-ua-hints', [reference], tested);
    expect(flags.map(x => x.checkId)).toEqual(['userAgent.platform:BooleanCheck']);
});
test('a hint the reference sends that is missing is flagged', () => {
    const tested = (0, testPlugins_1.clone)(reference);
    tested.data.headers[2].rawHeaders = tested.data.headers[2].rawHeaders.filter(([name]) => name !== 'sec-ch-ua-form-factors');
    delete tested.data.jsHighEntropyHints.formFactors;
    const flags = (0, testPlugins_1.scoreAgainst)(http_ua_hints_1.default, 'http-ua-hints', [reference], tested);
    expect(flags.map(x => x.checkId).sort()).toEqual([
        'hints:https:MainDomain:Document:/save:StringCheck',
        'js.formFactors:StringCheck',
        'js.keys:StringCheck',
        'matchesJs:sec-ch-ua-form-factors:BooleanCheck',
    ]);
});
//# sourceMappingURL=uaHints.test.js.map
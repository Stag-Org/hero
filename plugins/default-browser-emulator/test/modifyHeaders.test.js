"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const DataLoader_1 = require("../lib/DataLoader");
const BrowserEngineOptions_1 = require("../lib/BrowserEngineOptions");
const UserAgentOptions_1 = require("../lib/UserAgentOptions");
const selectUserAgentOption_1 = require("../lib/helpers/selectUserAgentOption");
const buildUserAgentData_1 = require("../lib/helpers/buildUserAgentData");
const modifyHeaders_1 = require("../lib/helpers/modifyHeaders");
const index_1 = require("../index");
// Issue #70: request headers must leave in the order Chrome sends them for the emulated version
const dataLoader = new DataLoader_1.default();
const browserEngineOptions = new BrowserEngineOptions_1.default(dataLoader, process.env.ULX_DEFAULT_BROWSER_ID);
const userAgentOptions = new UserAgentOptions_1.default(dataLoader, browserEngineOptions);
const chromeMajor = Number(index_1.defaultBrowserEngine.version.major);
const userAgentOption = (0, selectUserAgentOption_1.default)(`~ chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1} & windows = 11`, userAgentOptions);
const data = dataLoader.as(userAgentOption);
const userAgentData = (0, buildUserAgentData_1.default)(userAgentOption, data);
const emulationProfile = { userAgentOption, locale: 'en-US' };
const clientHints = {
    'sec-ch-ua': '"Chromium";v="158"',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"Windows"',
};
// a request as Chrome hands it to Hero's proxy: header names in Chrome's order
function request(headerNames, details) {
    const requestHeaders = {};
    for (const name of headerNames) {
        requestHeaders[name] = clientHints[name.toLowerCase()] ?? `${name} value`;
    }
    return {
        isSSL: true,
        isServerHttp2: false,
        method: 'GET',
        originType: 'same-origin',
        resourceType: 'Document',
        isFromRedirect: false,
        requestHeaders,
        ...details,
    };
}
function sentOrder(resource) {
    (0, modifyHeaders_1.default)(emulationProfile, data, userAgentData, resource);
    return Object.keys(resource.requestHeaders)
        .map(x => x.toLowerCase())
        .filter(x => !x.startsWith(':'));
}
// Chrome hands Hero sec-fetch-storage-access last; real Chrome sends it right after sec-fetch-dest
const crossSiteImage = [
    'Host',
    'Connection',
    'sec-ch-ua-platform',
    'User-Agent',
    'sec-ch-ua',
    'sec-ch-ua-mobile',
    'Accept',
    'Sec-Fetch-Site',
    'Sec-Fetch-Mode',
    'Sec-Fetch-Dest',
    'Referer',
    'Accept-Encoding',
    'Accept-Language',
    'Sec-Fetch-Storage-Access',
];
const crossSiteImageSent = [
    'sec-ch-ua-platform',
    'user-agent',
    'sec-ch-ua',
    'sec-ch-ua-mobile',
    'accept',
    'sec-fetch-site',
    'sec-fetch-mode',
    'sec-fetch-dest',
    'sec-fetch-storage-access',
    'referer',
    'accept-encoding',
    'accept-language',
];
// a navigation as Hero's Chrome sends it: the user-agent override puts the client hints first, and Accept-Language
// after User-Agent, whether or not the request follows a redirect
const navigation = [
    'Host',
    'Connection',
    'sec-ch-ua',
    'sec-ch-ua-mobile',
    'sec-ch-ua-platform',
    'Upgrade-Insecure-Requests',
    'User-Agent',
    'Accept-Language',
    'Accept',
    'Sec-Fetch-Site',
    'Sec-Fetch-Mode',
    'Sec-Fetch-User',
    'Sec-Fetch-Dest',
    'Referer',
    'Accept-Encoding',
];
// what real Chrome 158 sends (BrowserStack profiles)
const hintsFirst = [
    'sec-ch-ua',
    'sec-ch-ua-mobile',
    'sec-ch-ua-platform',
    'upgrade-insecure-requests',
    'user-agent',
    'accept',
    'sec-fetch-site',
    'sec-fetch-mode',
    'sec-fetch-user',
    'sec-fetch-dest',
    'referer',
    'accept-encoding',
    'accept-language',
];
const hintsAfterFetchDest = [
    'upgrade-insecure-requests',
    'user-agent',
    'accept',
    'sec-fetch-site',
    'sec-fetch-mode',
    'sec-fetch-user',
    'sec-fetch-dest',
    'sec-ch-ua',
    'sec-ch-ua-mobile',
    'sec-ch-ua-platform',
    'referer',
    'accept-encoding',
    'accept-language',
];
describe('request header order', () => {
    test('priority stays last, after cookie', () => {
        const names = [...navigation, 'Cookie', 'Priority'];
        for (const isServerHttp2 of [false, true]) {
            expect(sentOrder(request(names, { isServerHttp2 })).slice(-3)).toEqual([
                'accept-language',
                'cookie',
                'priority',
            ]);
        }
    });
    test("a header the recorded order doesn't have stays before the header Chrome sent after it", () => {
        const names = [...navigation];
        names.splice(names.indexOf('Referer'), 0, 'X-Page-Header');
        const order = sentOrder(request(names, {}));
        expect(order.indexOf('x-page-header')).toBe(order.indexOf('referer') - 1);
    });
    test('sec-fetch-storage-access follows sec-fetch-dest on cross-site images', () => {
        // Chrome sends this header since version 133, so older data has no position for it: then it stays where
        // Chrome put it
        const isRecorded = JSON.stringify(data.headers)
            .toLowerCase()
            .includes('sec-fetch-storage-access');
        const expected = isRecorded
            ? crossSiteImageSent
            : [
                ...crossSiteImageSent.filter(x => x !== 'sec-fetch-storage-access'),
                'sec-fetch-storage-access',
            ];
        for (const isServerHttp2 of [false, true]) {
            const order = sentOrder(request(crossSiteImage, { isServerHttp2, originType: 'cross-site', resourceType: 'Image' }));
            expect(order.filter(x => crossSiteImageSent.includes(x))).toEqual(expected);
        }
    });
    test.each([
        ['before upgrade-insecure-requests on a navigation', false, hintsFirst],
        ['after sec-fetch-dest on the navigation after a redirect', true, hintsAfterFetchDest],
    ])('client hints go %s, on every request', (_, isFromRedirect, expected) => {
        for (const isServerHttp2 of [false, true]) {
            for (let i = 0; i < 20; i += 1) {
                const order = sentOrder(request(navigation, { isServerHttp2, isFromRedirect }));
                expect(order.filter(x => expected.includes(x))).toEqual(expected);
            }
        }
    });
});
//# sourceMappingURL=modifyHeaders.test.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const v8 = require("v8");
const vm = require("vm");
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
// #258: request kinds Chrome builds differently from the recorded ones. Each pair is what Hero's Chrome hands the
// proxy (the user-agent override puts User-Agent and Accept-Language early) and what real Chrome 158 sends
// (DoubleAgent's request-type pages, BrowserStack and real-Mac profiles).
describe('request kinds the recorded orders do not cover', () => {
    const sent = (names, details) => {
        const resource = request(names, details);
        (0, modifyHeaders_1.default)(emulationProfile, data, userAgentData, resource);
        return Object.keys(resource.requestHeaders).map(x => x.toLowerCase());
    };
    test.each([
        [
            'a download',
            { resourceType: 'Fetch' },
            [
                'Host',
                'Connection',
                'User-Agent',
                'Accept-Language',
                'Sec-Fetch-Site',
                'Sec-Fetch-Mode',
                'Sec-Fetch-Dest',
                'Referer',
                'Accept-Encoding',
            ],
            [
                'host',
                'connection',
                'sec-fetch-site',
                'sec-fetch-mode',
                'sec-fetch-dest',
                'referer',
                'user-agent',
                'accept-encoding',
                'accept-language',
            ],
            { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'empty' },
        ],
        [
            "a dedicated worker's script",
            { resourceType: 'Other' },
            [
                'Host',
                'Connection',
                'Accept',
                'User-Agent',
                'Accept-Language',
                'Sec-Fetch-Site',
                'Sec-Fetch-Mode',
                'Sec-Fetch-Dest',
                'Referer',
                'Accept-Encoding',
            ],
            [
                'host',
                'connection',
                'accept',
                'sec-fetch-site',
                'sec-fetch-mode',
                'sec-fetch-dest',
                'referer',
                'user-agent',
                'accept-encoding',
                'accept-language',
            ],
            { 'Sec-Fetch-Mode': 'same-origin', 'Sec-Fetch-Dest': 'worker' },
        ],
        [
            "a worker's fetch",
            { resourceType: 'Fetch' },
            [
                'Host',
                'Connection',
                'User-Agent',
                'Accept-Language',
                'Accept',
                'Sec-Fetch-Site',
                'Sec-Fetch-Mode',
                'Sec-Fetch-Dest',
                'Referer',
                'Accept-Encoding',
            ],
            [
                'host',
                'connection',
                'user-agent',
                'accept',
                'sec-fetch-site',
                'sec-fetch-mode',
                'sec-fetch-dest',
                'referer',
                'accept-encoding',
                'accept-language',
            ],
            { 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'empty' },
        ],
        [
            'a speculation rules prefetch',
            { resourceType: 'Document' },
            [
                'Host',
                'Connection',
                'Upgrade-Insecure-Requests',
                'Sec-Purpose',
                'Sec-Speculation-Tags',
                'Accept',
                'sec-ch-ua',
                'sec-ch-ua-mobile',
                'sec-ch-ua-platform',
                'User-Agent',
                'Accept-Language',
                'Sec-Fetch-Site',
                'Sec-Fetch-Mode',
                'Sec-Fetch-Dest',
                'Referer',
                'Accept-Encoding',
            ],
            [
                'host',
                'connection',
                'upgrade-insecure-requests',
                'sec-purpose',
                'sec-speculation-tags',
                'accept',
                'sec-ch-ua',
                'sec-ch-ua-mobile',
                'sec-ch-ua-platform',
                'sec-fetch-site',
                'sec-fetch-mode',
                'sec-fetch-dest',
                'referer',
                'user-agent',
                'accept-encoding',
                'accept-language',
            ],
            { 'Sec-Purpose': 'prefetch', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' },
        ],
        [
            'an EventSource',
            { resourceType: 'EventSource' },
            [
                'Host',
                'Connection',
                'Pragma',
                'Cache-Control',
                'sec-ch-ua-platform',
                'User-Agent',
                'Accept',
                'sec-ch-ua',
                'Accept-Language',
                'sec-ch-ua-mobile',
                'Sec-Fetch-Site',
                'Sec-Fetch-Mode',
                'Sec-Fetch-Dest',
                'Referer',
                'Accept-Encoding',
            ],
            [
                'host',
                'connection',
                'pragma',
                'cache-control',
                'sec-ch-ua-platform',
                'user-agent',
                'accept',
                'sec-ch-ua',
                'sec-ch-ua-mobile',
                'sec-fetch-site',
                'sec-fetch-mode',
                'sec-fetch-dest',
                'referer',
                'accept-encoding',
                'accept-language',
            ],
            // what Chrome sends for an EventSource (the Chrome 158 references record these requests too)
            { Accept: 'text/event-stream', 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'empty' },
        ],
    ])('%s keeps the headers Chrome sent, in real Chrome order', (_, details, names, expected, values) => {
        const resource = request(names, details);
        Object.assign(resource.requestHeaders, values);
        const accept = resource.requestHeaders.Accept;
        (0, modifyHeaders_1.default)(emulationProfile, data, userAgentData, resource);
        expect(Object.keys(resource.requestHeaders).map(x => x.toLowerCase())).toEqual(expected);
        // no recorded value replaces Chrome's (a prefetch's Accept isn't a navigation's)
        expect(resource.requestHeaders.Accept).toBe(accept);
        expect(resource.requestHeaders['User-Agent']).toBe(userAgentOption.string);
    });
    test("a reload gets no Sec-Fetch-User, which Chrome doesn't send on one", () => {
        const names = ['Host', 'Connection', 'Cache-Control', ...navigation.slice(2)].filter(x => x !== 'Sec-Fetch-User');
        expect(sent(names, {})).not.toContain('sec-fetch-user');
    });
});
describe('header names', () => {
    function collectGarbage() {
        if (!global.gc)
            v8.setFlagsFromString('--expose-gc');
        const gc = (global.gc ?? vm.runInNewContext('gc'));
        gc();
        gc();
    }
    test('keeps no memory for the request header names it has seen', () => {
        const sendRequests = (count, offset) => {
            const name = Buffer.alloc(8 * 1024, 'X');
            for (let i = 0; i < count; i += 1) {
                const resource = request(['Host', 'Connection', 'Accept', 'Sec-Fetch-Site', 'Sec-Fetch-Mode', 'Sec-Fetch-Dest'], { resourceType: 'Fetch' });
                // a new, long name each time, as a page's fetch() can send
                name.write(`Y${offset + i}-`, 0, 'latin1');
                resource.requestHeaders[name.toString('latin1')] = '1';
                (0, modifyHeaders_1.default)(emulationProfile, data, userAgentData, resource);
            }
        };
        sendRequests(10, 0);
        collectGarbage();
        const before = process.memoryUsage().heapUsed;
        sendRequests(9e3, 10);
        collectGarbage();
        const retainedMb = (process.memoryUsage().heapUsed - before) / 1024 / 1024;
        // the names alone are over 70 MB
        expect(retainedMb).toBeLessThan(16);
    });
});
//# sourceMappingURL=modifyHeaders.test.js.map
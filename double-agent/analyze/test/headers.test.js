"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const http_basic_headers_1 = require("../plugins/http-basic-headers");
const Plugin_1 = require("../lib/Plugin");
const testPlugins_1 = require("./testPlugins");
const userAgentId = 'mac-os-15--chrome-158-0';
const page = {
    pageName: 'LoadedDirect',
    method: 'GET',
    protocol: 'https',
    domainType: 'MainDomain',
    originType: 'none',
    resourceType: 'Document',
    pathname: '/http-basic-headers/start',
    rawHeaders: [
        ['Host', 'example.test'],
        ['Connection', 'keep-alive'],
        ['User-Agent', 'Mozilla/5.0'],
        ['Accept', 'text/html'],
        ['Accept-Encoding', 'gzip, deflate, br, zstd'],
        ['Accept-Language', 'en-US,en;q=0.9'],
    ],
};
const realChrome = { userAgentId, data: [page] };
test('a header the reference does not send is flagged', () => {
    expect((0, testPlugins_1.scoreAgainst)(http_basic_headers_1.default, 'http-basic-headers', [realChrome], realChrome)).toEqual([]);
    // as a proxy might add it: not on the list of official headers, so no other check sees it
    const tested = (0, testPlugins_1.clone)(realChrome);
    tested.data[0].rawHeaders.push(['X-Forwarded-For', '203.0.113.7']);
    const flags = (0, testPlugins_1.scoreAgainst)(http_basic_headers_1.default, 'http-basic-headers', [realChrome], tested);
    expect(flags.map(x => [x.checkName, x.checkId])).toEqual([
        [Plugin_1.extraCheckName, 'https:GET:x-forwarded-for:StringCaseCheck:Extra'],
    ]);
});
//# sourceMappingURL=headers.test.js.map
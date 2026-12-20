"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const browser_webrtc_1 = require("../plugins/browser-webrtc");
const testPlugins_1 = require("./testPlugins");
const userAgentId = 'mac-os-26--chrome-158-0';
function profile(overrides = {}) {
    return {
        userAgentId,
        data: {
            https: {
                gathered: true,
                hostCandidates: ['mdns'],
                publicAddress: 'matches-connection',
                stunServerAddress: 'matches-candidate',
                ...overrides,
            },
        },
    };
}
function flags(tested) {
    return (0, testPlugins_1.scoreAgainst)(browser_webrtc_1.default, 'browser-webrtc', [profile()], tested).map(x => x.checkId);
}
test('a browser whose WebRTC addresses agree passes', () => {
    expect(flags(profile())).toEqual([]);
    // UDP blocked: nothing to compare
    expect(flags(profile({ publicAddress: 'none', stunServerAddress: 'not-seen' }))).toEqual([]);
});
test('a public address that differs from the connection fails', () => {
    expect(flags(profile({ publicAddress: 'differs-from-connection' }))).toEqual([
        'webrtc.publicAddress:ExpectedValuesCheck',
    ]);
});
test('candidates rewritten in the page fail against the STUN server', () => {
    expect(flags(profile({ stunServerAddress: 'differs-from-candidate' }))).toEqual([
        'webrtc.stunServerAddress:ExpectedValuesCheck',
    ]);
});
test('raw local addresses fail where Chrome hides them', () => {
    expect(flags(profile({ hostCandidates: ['ipv4'] }))).toEqual([
        'webrtc.hostCandidates:StringCheck',
    ]);
});
//# sourceMappingURL=webrtc.test.js.map
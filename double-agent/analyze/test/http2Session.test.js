"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const http2_session_1 = require("../plugins/http2-session");
const CheckGenerator_1 = require("../plugins/http2-session/lib/CheckGenerator");
const testPlugins_1 = require("./testPlugins");
const userAgentId = 'mac-os-15--chrome-158-0';
// What the collect server recorded for Chrome 158 before the frame tap read SETTINGS and WINDOW_UPDATE
const chromeSettings = {
    headerTableSize: 65536,
    enablePush: false,
    initialWindowSize: 6291456,
    maxHeaderListSize: 262144,
};
const firstRequest = {
    type: 'stream',
    data: { id: 1, path: '/http2-session/', flags: 37, weight: 16, remoteWindowSize: 15728640 },
};
function profile(activity) {
    return { userAgentId, data: { sessions: [{ id: '1', activity }] } };
}
const olderProfile = profile([
    { type: 'remoteSettings', data: { settings: chromeSettings, remoteWindowSize: 65535 } },
    firstRequest,
]);
// The same connection as the frame tap records it
const tappedProfile = profile([
    { type: 'remoteSettings', data: { settings: chromeSettings, remoteWindowSize: 65535 } },
    {
        type: 'settingsFrame',
        data: [
            [1, 65536],
            [2, 0],
            [4, 6291456],
            [6, 262144],
        ],
    },
    { type: 'connectionWindowUpdate', data: 15663105 },
    firstRequest,
]);
function checkValues(testProfile) {
    const values = {};
    for (const check of new CheckGenerator_1.default(testProfile).checks) {
        values[check.meta.path] = check.args[0];
    }
    return values;
}
test('every SETTINGS value Chrome sends and its WINDOW_UPDATE increment become checks', () => {
    expect(checkValues(olderProfile)).toMatchObject({
        'remoteSettings.headerTableSize': 65536,
        'remoteSettings.enablePush': false,
        'remoteSettings.initialWindowSize': 6291456,
        'remoteSettings.maxHeaderListSize': 262144,
        'remoteSettings.keys': 'enablePush,headerTableSize,initialWindowSize,maxHeaderListSize',
        connectionWindowUpdate: 15663105,
    });
    expect(checkValues(tappedProfile)).toMatchObject({
        settingsFrame: '1:65536;2:0;4:6291456;6:262144',
        connectionWindowUpdate: 15663105,
    });
});
test('a different setting, an extra setting or another window increment is flagged', () => {
    const tested = profile([
        {
            type: 'remoteSettings',
            data: {
                settings: { ...chromeSettings, initialWindowSize: 65535 * 2, maxConcurrentStreams: 1000 },
            },
        },
        { ...firstRequest, data: { ...firstRequest.data, remoteWindowSize: 65535 + 1000 } },
    ]);
    const flags = (0, testPlugins_1.scoreAgainst)(http2_session_1.default, 'http2-session', [olderProfile], tested);
    expect(flags.map(x => x.checkId).sort()).toEqual([
        'connectionWindowUpdate:NumberCheck',
        'remoteSettings.initialWindowSize:NumberCheck',
        'remoteSettings.keys:StringCheck',
    ]);
    expect((0, testPlugins_1.scoreAgainst)(http2_session_1.default, 'http2-session', [olderProfile], tappedProfile)).toEqual([]);
});
test('the Akamai HTTP/2 fingerprint joins SETTINGS, WINDOW_UPDATE, PRIORITY and pseudo-header order', () => {
    const chrome = profile([
        ...tappedProfile.data.sessions[0].activity.slice(0, -1),
        { type: 'priorityFrames', data: [] },
        {
            ...firstRequest,
            data: {
                ...firstRequest.data,
                pseudoHeaderOrder: [':method', ':authority', ':scheme', ':path'],
            },
        },
    ]);
    expect(checkValues(chrome)).toMatchObject({
        'frame.pseudoHeaderOrder': ':method,:authority,:scheme,:path',
        akamaiFingerprint: '1:65536;2:0;4:6291456;6:262144|15663105|0|m,a,s,p',
    });
    // older profiles don't have one
    expect(checkValues(tappedProfile).akamaiFingerprint).toBeUndefined();
    const otherOrder = JSON.parse(JSON.stringify(chrome));
    otherOrder.data.sessions[0].activity.at(-1).data.pseudoHeaderOrder = [
        ':method',
        ':path',
        ':authority',
        ':scheme',
    ];
    const flags = (0, testPlugins_1.scoreAgainst)(http2_session_1.default, 'http2-session', [chrome], otherOrder);
    expect(flags.map(x => x.checkId).sort()).toEqual([
        'akamaiFingerprint:StringCheck',
        'frame.pseudoHeaderOrder:StringCheck',
    ]);
});
//# sourceMappingURL=http2Session.test.js.map
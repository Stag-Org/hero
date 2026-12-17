"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const http2_session_1 = require("../plugins/http2-session");
const ProfileUtils_1 = require("@double-agent/config/lib/ProfileUtils");
const testPlugins_1 = require("./testPlugins");
const userAgentId = 'windows-11--chrome-158-0';
function profile(settings, windowIncrement = 15663105) {
    return {
        userAgentId,
        data: {
            sessions: [
                {
                    id: '1',
                    activity: [
                        { type: 'remoteSettings', data: { settings } },
                        { type: 'connectionWindowUpdate', data: windowIncrement },
                    ],
                },
            ],
        },
    };
}
// Two machines that profiled the same user agent and differ in one value
const machineA = profile({ headerTableSize: 65536, initialWindowSize: 6291456 });
const machineB = profile({ headerTableSize: 65536, initialWindowSize: 131072 });
test('a browser that matches either machine passes', () => {
    expect((0, testPlugins_1.scoreAgainst)(http2_session_1.default, 'http2-session', [machineA, machineB], machineA)).toEqual([]);
    expect((0, testPlugins_1.scoreAgainst)(http2_session_1.default, 'http2-session', [machineA, machineB], machineB)).toEqual([]);
    // with one machine as the reference, the other's value fails
    expect((0, testPlugins_1.scoreAgainst)(http2_session_1.default, 'http2-session', [machineA], machineB).map(x => x.checkId)).toEqual(['remoteSettings.initialWindowSize:NumberCheck']);
});
test('a value neither machine has fails, once per check', () => {
    const other = profile({ headerTableSize: 65536, initialWindowSize: 65535 });
    const flags = (0, testPlugins_1.scoreAgainst)(http2_session_1.default, 'http2-session', [machineA, machineB], other);
    expect(flags.map(x => x.checkId)).toEqual(['remoteSettings.initialWindowSize:NumberCheck']);
});
test('what every machine has is still required', () => {
    const tested = profile({ headerTableSize: 4096, initialWindowSize: 131072 }, 1000);
    const flags = (0, testPlugins_1.scoreAgainst)(http2_session_1.default, 'http2-session', [machineA, machineB], tested);
    expect(flags.map(x => x.checkId).sort()).toEqual([
        'connectionWindowUpdate:NumberCheck',
        'remoteSettings.headerTableSize:NumberCheck',
    ]);
});
test('profile folders name their machine after an @', () => {
    expect((0, ProfileUtils_1.userAgentIdFromProfileDir)('mac-os-15--chrome-158-0@studio')).toBe('mac-os-15--chrome-158-0');
    expect((0, ProfileUtils_1.userAgentIdFromProfileDir)('mac-os-15--chrome-158-0')).toBe('mac-os-15--chrome-158-0');
});
//# sourceMappingURL=multipleProfiles.test.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const getTcpSettingsForOs_1 = require("../lib/utils/getTcpSettingsForOs");
test('Windows 10 and later get Windows TCP settings (#176)', () => {
    expect((0, getTcpSettingsForOs_1.default)('windows', { major: '10', minor: '0' })).toEqual({
        ttl: 128,
        windowSize: 64240,
    });
    expect((0, getTcpSettingsForOs_1.default)('windows', { major: '11', minor: '0' })).toEqual({
        ttl: 128,
        windowSize: 64240,
    });
    expect((0, getTcpSettingsForOs_1.default)('windows', { major: '7', minor: '0' })).toEqual({
        ttl: 128,
        windowSize: 8192,
    });
    expect((0, getTcpSettingsForOs_1.default)('mac-os', { major: '15', minor: '0' })).toEqual({
        ttl: 64,
        windowSize: 65535,
    });
});
//# sourceMappingURL=tcpSettings.test.js.map
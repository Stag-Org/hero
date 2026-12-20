"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const http3_upgrade_1 = require("../plugins/http3-upgrade");
const testPlugins_1 = require("./testPlugins");
const userAgentId = 'windows-11--chrome-158-0';
const profile = (https) => ({ userAgentId, data: { https } });
test('a browser that never tries HTTP/3 fails against one that did', () => {
    const reference = profile({ attempted: true, quicVersion: '00000001' });
    expect((0, testPlugins_1.scoreAgainst)(http3_upgrade_1.default, 'http3-upgrade', [reference], reference)).toEqual([]);
    expect((0, testPlugins_1.scoreAgainst)(http3_upgrade_1.default, 'http3-upgrade', [reference], profile({ attempted: false })).map(x => x.checkId)).toEqual(['h3.attempted:BooleanCheck', 'h3.quicVersion:StringCheck']);
});
//# sourceMappingURL=http3Upgrade.test.js.map
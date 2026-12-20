"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const ip_location_1 = require("../plugins/ip-location");
const testPlugins_1 = require("./testPlugins");
const userAgentId = 'windows-11--chrome-158-0';
const profile = (https) => ({ userAgentId, data: { https } });
test('a time zone or language from somewhere else fails', () => {
    const reference = profile({ timeZone: 'matches-ip', language: 'matches-ip-country' });
    const flags = (tested) => (0, testPlugins_1.scoreAgainst)(ip_location_1.default, 'ip-location', [reference], tested).map(x => x.checkId);
    expect(flags(reference)).toEqual([]);
    expect(flags(profile({ timeZone: 'unknown', language: 'english' }))).toEqual([]);
    expect(flags(profile({ timeZone: 'differs-from-ip', language: 'other' }))).toEqual([
        'ip.timeZone:ExpectedValuesCheck',
        'ip.language:ExpectedValuesCheck',
    ]);
});
//# sourceMappingURL=ipLocation.test.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const compareLocation_1 = require("../plugins/ip-location/lib/compareLocation");
const winter = new Date(Date.UTC(2026, 0, 15, 12));
const summer = new Date(Date.UTC(2026, 6, 15, 12));
test('reads a time zone offset in getTimezoneOffset sign', () => {
    expect((0, compareLocation_1.offsetOfTimeZone)('America/Los_Angeles', winter)).toBe(480);
    expect((0, compareLocation_1.offsetOfTimeZone)('America/Los_Angeles', summer)).toBe(420);
    expect((0, compareLocation_1.offsetOfTimeZone)('Asia/Kolkata', winter)).toBe(-330);
    expect((0, compareLocation_1.offsetOfTimeZone)('Not/AZone', winter)).toBeUndefined();
});
test('compares the time zone and first language with the IP location', () => {
    const berlin = { timeZone: 'Europe/Berlin', countryCode: 'DE' };
    expect((0, compareLocation_1.compareLocation)(berlin, { timeZone: 'Europe/Berlin', timezoneOffset: -60, languages: ['de-DE', 'de'] }, winter)).toEqual({ timeZone: 'matches-ip', language: 'matches-ip-country' });
    // another zone with the same offset, English anywhere
    expect((0, compareLocation_1.compareLocation)(berlin, { timeZone: 'Europe/Paris', timezoneOffset: -60, languages: ['en-US'] }, winter)).toEqual({ timeZone: 'matches-ip', language: 'english' });
    // a host's settings behind a proxy
    expect((0, compareLocation_1.compareLocation)(berlin, { timeZone: 'UTC', timezoneOffset: 0, languages: ['ja-JP'] }, winter)).toEqual({ timeZone: 'differs-from-ip', language: 'other' });
    expect((0, compareLocation_1.compareLocation)(null, { timeZone: 'UTC', languages: ['en-US'] })).toEqual({
        timeZone: 'unknown',
        language: 'unknown',
    });
});
test('without a time zone in the database, compares with the solar time of the longitude', () => {
    const kashgar = { longitude: 76, countryCode: 'CN' };
    expect((0, compareLocation_1.compareLocation)(kashgar, { timeZone: 'Asia/Shanghai', timezoneOffset: -480, languages: ['zh-CN'] }, winter)).toEqual({ timeZone: 'matches-ip', language: 'matches-ip-country' });
    const oregon = { longitude: -120.5, countryCode: 'US' };
    expect((0, compareLocation_1.compareLocation)(oregon, { timeZone: 'UTC', timezoneOffset: 0 }, winter).timeZone).toBe('differs-from-ip');
    expect((0, compareLocation_1.compareLocation)(oregon, { timeZone: 'America/Los_Angeles', timezoneOffset: 480 }, winter)
        .timeZone).toBe('matches-ip');
    // across the date line: Kiribati's Line Islands are UTC+14 at 157 degrees west
    expect((0, compareLocation_1.compareLocation)({ longitude: -157.4 }, { timeZone: 'Pacific/Kiritimati', timezoneOffset: -840 })
        .timeZone).toBe('matches-ip');
});
//# sourceMappingURL=ipLocation.test.js.map
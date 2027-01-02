import GeoIpDatabase from '../plugins/ip-location/lib/GeoIpDatabase';
import { compareLocation, offsetOfTimeZone } from '../plugins/ip-location/lib/compareLocation';

const winter = new Date(Date.UTC(2026, 0, 15, 12));
const summer = new Date(Date.UTC(2026, 6, 15, 12));

test('reads a time zone offset in getTimezoneOffset sign', () => {
  expect(offsetOfTimeZone('America/Los_Angeles', winter)).toBe(480);
  expect(offsetOfTimeZone('America/Los_Angeles', summer)).toBe(420);
  expect(offsetOfTimeZone('Asia/Kolkata', winter)).toBe(-330);
  expect(offsetOfTimeZone('Not/AZone', winter)).toBeUndefined();
});

test('compares the time zone and first language with the IP location', () => {
  const berlin = { timeZone: 'Europe/Berlin', countryCode: 'DE' };
  expect(
    compareLocation(
      berlin,
      { timeZone: 'Europe/Berlin', timezoneOffset: -60, languages: ['de-DE', 'de'] },
      winter,
    ),
  ).toEqual({ timeZone: 'matches-ip', language: 'matches-ip-country' });
  // another zone with the same offset, English anywhere
  expect(
    compareLocation(
      berlin,
      { timeZone: 'Europe/Paris', timezoneOffset: -60, languages: ['en-US'] },
      winter,
    ),
  ).toEqual({ timeZone: 'matches-ip', language: 'english' });
  // a host's settings behind a proxy
  expect(
    compareLocation(berlin, { timeZone: 'UTC', timezoneOffset: 0, languages: ['ja-JP'] }, winter),
  ).toEqual({ timeZone: 'differs-from-ip', language: 'other' });
  expect(compareLocation(null, { timeZone: 'UTC', languages: ['en-US'] })).toEqual({
    timeZone: 'unknown',
    language: 'unknown',
  });
});

test('without a time zone in the database, compares with the solar time of the longitude', () => {
  const kashgar = { longitude: 76, countryCode: 'CN' };
  expect(
    compareLocation(
      kashgar,
      { timeZone: 'Asia/Shanghai', timezoneOffset: -480, languages: ['zh-CN'] },
      winter,
    ),
  ).toEqual({ timeZone: 'matches-ip', language: 'matches-ip-country' });
  const oregon = { longitude: -120.5, countryCode: 'US' };
  expect(compareLocation(oregon, { timeZone: 'UTC', timezoneOffset: 0 }, winter).timeZone).toBe(
    'differs-from-ip',
  );
  expect(
    compareLocation(oregon, { timeZone: 'America/Los_Angeles', timezoneOffset: 480 }, winter)
      .timeZone,
  ).toBe('matches-ip');
  // across the date line: Kiribati's Line Islands are UTC+14 at 157 degrees west
  expect(
    compareLocation({ longitude: -157.4 }, { timeZone: 'Pacific/Kiritimati', timezoneOffset: -840 })
      .timeZone,
  ).toBe('matches-ip');
});

test('concurrent opens share a failure and the next call retries', async () => {
  const files = require('node:fs').promises;
  const read = vi
    .spyOn(files, 'readFile')
    .mockRejectedValueOnce(new Error('busy'))
    .mockRejectedValueOnce(new Error('retry'));
  try {
    const db = new GeoIpDatabase('unused');
    const pair = await Promise.allSettled([db.lookup('192.0.2.1'), db.lookup('192.0.2.1')]);
    expect(pair.map(item => item.status)).toEqual(['rejected', 'rejected']);
    await expect(db.lookup('192.0.2.1')).rejects.toThrow('retry');
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    read.mockRestore();
  }
});

test("accepts a country's other official languages", () => {
  const language = (countryCode: string, first: string): string =>
    compareLocation({ countryCode }, { languages: [first] }, winter).language;
  for (const [countryCode, first] of [
    ['CH', 'it-CH'],
    ['ES', 'ca-ES'],
    ['NO', 'nn-NO'],
    ['NO', 'no'],
    ['IN', 'ta-IN'],
    ['IN', 'bn-IN'],
  ]) {
    expect([first, language(countryCode, first)]).toEqual([first, 'matches-ip-country']);
  }
  expect(language('CH', 'es-ES')).toBe('other');
  expect(language('DE', 'it-IT')).toBe('other');
});

import countryLanguages from './CountryLanguages';

// Official languages (also of a region) that CountryLanguages leaves out: it has only those Hero picks for a country,
// by share of the population. Norway's browsers also send `no` and `nn`.
const otherOfficialLanguages: Record<string, string[]> = {
  AF: ['ps'],
  BA: ['hr', 'sr'],
  BY: ['ru'],
  CH: ['it', 'rm'],
  ES: ['ca', 'eu', 'gl'],
  GB: ['cy', 'gd'],
  IE: ['ga'],
  IN: ['as', 'bn', 'gu', 'kn', 'ml', 'mr', 'ne', 'or', 'pa', 'sd', 'ta', 'te', 'ur'],
  IQ: ['ku', 'ckb'],
  IT: ['de', 'fr', 'sl'],
  LU: ['lb'],
  MK: ['sq'],
  MO: ['pt'],
  MT: ['mt'],
  NO: ['no', 'nn'],
  NZ: ['mi'],
  SG: ['ms', 'ta'],
  SJ: ['no', 'nn'],
  XK: ['sr'],
  ZA: ['af', 'nso', 'st', 'tn', 'ts', 'xh', 'zu'],
};

export interface IIpLocation {
  // MaxMind databases have the time zone; DB-IP's free one only the coordinates
  timeZone?: string;
  longitude?: number;
  countryCode?: string;
}

// how far (in hours) a time zone may be from the IP's solar time when only the coordinates are known: wide enough for
// one-zone countries (all of China is UTC+8) and summer time, narrow enough to catch another continent's zone
const solarToleranceHours = 3.5;

export interface IBrowserLocale {
  timeZone?: string;
  // minutes, as Date.prototype.getTimezoneOffset returns them (UTC minus local time)
  timezoneOffset?: number;
  languages?: string[];
}

export function compareLocation(
  ip: IIpLocation | null,
  browser: IBrowserLocale,
  now = new Date(),
): {
  timeZone: 'matches-ip' | 'differs-from-ip' | 'unknown';
  language: 'matches-ip-country' | 'english' | 'other' | 'unknown';
} {
  let timeZone: 'matches-ip' | 'differs-from-ip' | 'unknown' = 'unknown';
  const browserOffset = Number.isFinite(browser.timezoneOffset)
    ? browser.timezoneOffset
    : browser.timeZone
      ? offsetOfTimeZone(browser.timeZone, now)
      : undefined;
  if (ip?.timeZone && (browser.timeZone || browserOffset !== undefined)) {
    const ipOffset = offsetOfTimeZone(ip.timeZone, now);
    // two zones of one offset (eg Europe/Berlin and Europe/Paris) are both plausible
    const sameZone = browser.timeZone === ip.timeZone;
    const sameOffset = ipOffset !== undefined && ipOffset === browserOffset;
    timeZone = sameZone || sameOffset ? 'matches-ip' : 'differs-from-ip';
  } else if (Number.isFinite(ip?.longitude) && browserOffset !== undefined) {
    const solarHours = ip.longitude / 15;
    const browserHours = -browserOffset / 60;
    const difference = Math.abs(browserHours - solarHours) % 24;
    timeZone =
      Math.min(difference, 24 - difference) <= solarToleranceHours
        ? 'matches-ip'
        : 'differs-from-ip';
  }

  let language: 'matches-ip-country' | 'english' | 'other' | 'unknown' = 'unknown';
  const first = String(browser.languages?.[0] ?? '').toLowerCase();
  const country = ip?.countryCode?.toUpperCase();
  if (first && country && countryLanguages[country]) {
    const primary = first.split('-')[0];
    const countryPrimaries = new Set([
      ...countryLanguages[country].map(([list]) => list.split(',')[0].split('-')[0].toLowerCase()),
      ...(otherOfficialLanguages[country] ?? []),
    ]);
    if (countryPrimaries.has(primary)) language = 'matches-ip-country';
    else if (primary === 'en') language = 'english';
    else language = 'other';
  }
  return { timeZone, language };
}

// minutes, in getTimezoneOffset's sign (UTC minus local)
export function offsetOfTimeZone(timeZone: string, date: Date): number | undefined {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(date);
    const value = (type: string): number => Number(parts.find(x => x.type === type)?.value);
    const local = Date.UTC(
      value('year'),
      value('month') - 1,
      value('day'),
      value('hour'),
      value('minute'),
      value('second'),
    );
    return Math.round((Math.floor(date.getTime() / 1000) * 1000 - local) / 60e3);
  } catch {
    return undefined;
  }
}

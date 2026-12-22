"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.compareLocation = compareLocation;
exports.offsetOfTimeZone = offsetOfTimeZone;
const CountryLanguages_1 = require("./CountryLanguages");
// how far (in hours) a time zone may be from the IP's solar time when only the coordinates are known: wide enough for
// one-zone countries (all of China is UTC+8) and summer time, narrow enough to catch another continent's zone
const solarToleranceHours = 3.5;
function compareLocation(ip, browser, now = new Date()) {
    let timeZone = 'unknown';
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
    }
    else if (Number.isFinite(ip?.longitude) && browserOffset !== undefined) {
        const solarHours = ip.longitude / 15;
        const browserHours = -browserOffset / 60;
        const difference = Math.abs(browserHours - solarHours) % 24;
        timeZone =
            Math.min(difference, 24 - difference) <= solarToleranceHours
                ? 'matches-ip'
                : 'differs-from-ip';
    }
    let language = 'unknown';
    const first = String(browser.languages?.[0] ?? '').toLowerCase();
    const country = ip?.countryCode?.toUpperCase();
    if (first && country && CountryLanguages_1.default[country]) {
        const primary = first.split('-')[0];
        const countryPrimaries = new Set(CountryLanguages_1.default[country].map(([list]) => list.split(',')[0].split('-')[0].toLowerCase()));
        if (countryPrimaries.has(primary))
            language = 'matches-ip-country';
        else if (primary === 'en')
            language = 'english';
        else
            language = 'other';
    }
    return { timeZone, language };
}
// minutes, in getTimezoneOffset's sign (UTC minus local)
function offsetOfTimeZone(timeZone, date) {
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
        const value = (type) => Number(parts.find(x => x.type === type)?.value);
        const local = Date.UTC(value('year'), value('month') - 1, value('day'), value('hour'), value('minute'), value('second'));
        return Math.round((Math.floor(date.getTime() / 1000) * 1000 - local) / 60e3);
    }
    catch {
        return undefined;
    }
}
//# sourceMappingURL=compareLocation.js.map
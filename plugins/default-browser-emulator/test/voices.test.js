"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const voicesForLocale_1 = require("../lib/helpers/voicesForLocale");
// as Chrome 158 on macOS lists them (a few of the 190)
const macVoices = [
    { default: true, lang: 'en-US', localService: true, name: 'Samantha', voiceURI: 'Samantha' },
    { default: false, lang: 'en-US', localService: true, name: 'Albert', voiceURI: 'Albert' },
    { default: false, lang: 'en-GB', localService: true, name: 'Daniel', voiceURI: 'Daniel' },
    { default: false, lang: 'de-DE', localService: true, name: 'Anna', voiceURI: 'Anna' },
    { default: false, lang: 'fr-CA', localService: true, name: 'Amélie', voiceURI: 'Amélie' },
];
const defaults = (locale) => (0, voicesForLocale_1.default)(macVoices, locale)
    .filter(x => x.default)
    .map(x => x.name);
test('exactly one voice is the default, as in Chrome', () => {
    // every en-US voice used to be marked as the default
    expect(defaults('en-US')).toEqual(['Samantha']);
    expect(defaults('en-GB')).toEqual(['Samantha']);
    expect(defaults('de-DE')).toEqual(['Anna']);
    expect(defaults('fr-FR')).toEqual(['Amélie']);
    expect(defaults('ja-JP')).toEqual(['Samantha']);
});
test('sessions get their own copies of the voices', () => {
    (0, voicesForLocale_1.default)(macVoices, 'de-DE');
    expect(macVoices.filter(x => x.default).map(x => x.name)).toEqual(['Samantha']);
});
//# sourceMappingURL=voices.test.js.map
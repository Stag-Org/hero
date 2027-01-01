"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * Generates lib/CountryLanguages.ts: for each country code, the browser language lists a session that
 * exits there can use with `localeFromIp`, weighted by how many people in the country speak each one.
 *
 * Source: Unicode CLDR's territory information (share of each territory's population that speaks a
 * language, and whether the language is official), pinned to one CLDR release so a run always gives
 * the same file. Run it again only to move to a newer CLDR release:
 *
 *   pnpm exec tsx plugins/default-browser-emulator/scripts/generateCountryLanguages.ts
 *
 * Rules:
 * - Candidates are the country's official (or de facto official) languages that Chrome's interface is
 *   offered in, spoken by at least `minimumSharePercent` of the population. Each is weighted by that
 *   share. When none qualifies, the most spoken such language is used; with none at all, US English.
 * - A language list reads the way Chrome sends one from an install in that language: the language
 *   with the country, the bare language, then US English (eg "de-DE,de,en-US,en"). Chrome adds the
 *   q-values itself.
 */
const Fs = __importStar(require("fs"));
const Path = __importStar(require("path"));
const cldrRelease = '46.0.0';
const cldrBaseUrl = `https://raw.githubusercontent.com/unicode-org/cldr-json/${cldrRelease}/cldr-json/cldr-core/supplemental`;
const minimumSharePercent = 15;
const outputPath = Path.join(__dirname, '../lib/CountryLanguages.ts');
// Languages Chrome's desktop interface is offered in (chrome://settings/languages, "Display Google
// Chrome in this language"). People mostly browse in their operating system's language, and Windows
// and macOS are offered in the same set or a smaller one.
const chromeInterfaceLanguages = new Set(`af am ar as az be bg bn bs ca cs cy da de el en es et eu fa fi fil fr gl gu he hi hr hu hy id is it
  ja ka kk km kn ko ky lo lt lv mk ml mn mr ms my nb ne nl or pa pl pt ro ru si sk sl sq sr sv sw ta te
  th tr uk ur uz vi zh zu`.split(/\s+/));
// CLDR codes that Chrome writes differently
const chromeLanguageCodes = { no: 'nb', iw: 'he', tl: 'fil' };
async function fetchJson(name) {
    const response = await fetch(`${cldrBaseUrl}/${name}.json`);
    if (!response.ok)
        throw new Error(`Could not download ${name}.json (${response.status})`);
    return (await response.json());
}
function languageList(language, countryCode) {
    const tags = [`${language}-${countryCode}`, language];
    if (language !== 'en')
        tags.push('en-US', 'en');
    return tags.join(',');
}
async function main() {
    const territoryInfo = (await fetchJson('territoryInfo')).supplemental.territoryInfo;
    const countries = {};
    for (const [countryCode, info] of Object.entries(territoryInfo)) {
        if (!/^[A-Z]{2}$/.test(countryCode))
            continue;
        // share per Chrome language (scripts such as zh_Hant and sr_Latn fold into their language)
        const official = new Map();
        const all = new Map();
        for (const [cldrCode, details] of Object.entries(info.languagePopulation ?? {})) {
            const base = cldrCode.split('_')[0];
            const language = chromeLanguageCodes[base] ?? base;
            if (!chromeInterfaceLanguages.has(language))
                continue;
            const share = Number(details._populationPercent);
            if (!(share > 0))
                continue;
            all.set(language, Math.max(all.get(language) ?? 0, share));
            if (details._officialStatus === 'official' ||
                details._officialStatus === 'de_facto_official') {
                official.set(language, Math.max(official.get(language) ?? 0, share));
            }
        }
        let candidates = [...official].filter(([, share]) => share >= minimumSharePercent);
        if (!candidates.length) {
            const pool = official.size ? official : all;
            const top = [...pool].sort((a, b) => b[1] - a[1])[0];
            candidates = top ? [top] : [];
        }
        if (!candidates.length) {
            // uninhabited or no data (eg, Antarctica)
            countries[countryCode] = [['en-US,en', 100]];
            continue;
        }
        countries[countryCode] = candidates
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .map(([language, share]) => {
            const list = languageList(language, countryCode);
            const primary = list.split(',')[0];
            if (Intl.getCanonicalLocales(primary)[0] !== primary) {
                throw new Error(`${primary} is not a canonical language tag`);
            }
            return [list, Number(share.toFixed(2))];
        });
    }
    const lines = Object.keys(countries)
        .sort()
        .map(code => `  ${code}: ${JSON.stringify(countries[code])},`);
    const source = `// Generated by scripts/generateCountryLanguages.ts from Unicode CLDR ${cldrRelease}. Do not edit.
//
// Country code (ISO 3166-1 alpha-2) -> [browser language list, weight]. The weight is the share of the
// country's population that speaks the language, in percent.
// biome-ignore format: one country per line, as the generator writes them
const countryLanguages: Record<string, [languages: string, weight: number][]> = {
${lines.join('\n')}
};

export default countryLanguages;
`;
    Fs.writeFileSync(outputPath, source);
    console.log(`Wrote ${Object.keys(countries).length} countries to ${outputPath}`);
}
main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
//# sourceMappingURL=generateCountryLanguages.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Pool_1 = require("@stag-org/unblocked-agent/lib/Pool");
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const index_1 = require("../index");
const CountryLanguages_1 = require("../lib/CountryLanguages");
const localeAndGeolocationFromIp_1 = require("../lib/helpers/localeAndGeolocationFromIp");
let koaServer;
let pool;
const logger = unblocked_agent_testing_1.TestLogger.forTest(module);
const originalResolver = index_1.default.geoIpResolver;
const originalTimeoutMs = index_1.default.geoIpLookupTimeoutMs;
const originalLocaleFromIp = index_1.default.localeFromIp;
const originalGeolocationFromIp = index_1.default.geolocationFromIp;
const munich = {
    timezoneId: 'Europe/Berlin',
    countryCode: 'DE',
    latitude: 48.1374,
    longitude: 11.5755,
};
// ISO 3166-1 alpha-2 codes in use, plus XK (Kosovo), which MaxMind's GeoLite2 also uses
const countryCodes = `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR
  BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG
  EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT
  HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT
  LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO
  NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ
  SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ
  VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW`.split(/\s+/);
// What a page, an iframe and a worker report, and the Accept-Language of a page and a worker request
const readLanguages = `(async () => {
  const read = () => ({
    language: navigator.language,
    languages: [...navigator.languages],
    intl: Intl.DateTimeFormat().resolvedOptions().locale,
    numberFormat: new Intl.NumberFormat().resolvedOptions().locale,
  });
  // a blob worker can't resolve a relative URL
  const workerSource =
    'fetch("' + location.origin + '/headers?from=worker").then(() => postMessage((' + read.toString() + ')()))';
  const workerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
  const worker = await new Promise(resolve => {
    new Worker(workerUrl).onmessage = message => resolve(message.data);
  });
  const frame = document.createElement('iframe');
  document.body.appendChild(frame);
  const iframe = frame.contentWindow.eval('(' + read.toString() + ')()');
  await fetch('/headers?from=page');
  return { page: read(), worker, iframe };
})()`;
let acceptLanguages = {};
beforeEach(unblocked_agent_testing_1.Helpers.beforeEach);
beforeAll(async () => {
    pool = new Pool_1.default({ plugins: [index_1.default] });
    unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
    await pool.start();
    koaServer = await unblocked_agent_testing_1.Helpers.runKoaServer();
    koaServer.get('/page', ctx => {
        acceptLanguages.document = ctx.get('accept-language');
        ctx.body = '<html><body></body></html>';
    });
    koaServer.get('/headers', ctx => {
        acceptLanguages[String(ctx.query.from)] = ctx.get('accept-language');
        ctx.body = 'ok';
    });
});
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
afterEach(async () => {
    jest.restoreAllMocks();
    acceptLanguages = {};
    index_1.default.geoIpResolver = originalResolver;
    index_1.default.geoIpLookupTimeoutMs = originalTimeoutMs;
    index_1.default.localeFromIp = originalLocaleFromIp;
    index_1.default.geolocationFromIp = originalGeolocationFromIp;
    await unblocked_agent_testing_1.Helpers.afterEach();
});
function useResolver(lookup) {
    const mock = jest.fn(lookup);
    index_1.default.geoIpResolver = { lookup: mock };
    return mock;
}
async function openSession(options) {
    const agent = pool.createAgent({
        logger,
        options: { upstreamProxyIpMask: { publicIp: '203.0.113.7' }, ...options },
    });
    unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
    const page = await agent.newPage();
    await page.goto(`${koaServer.baseUrl}/page`);
    return { agent, page };
}
function expectEverySurface(result, language, languages) {
    for (const surface of ['page', 'iframe', 'worker']) {
        expect({ surface, ...result[surface] }).toEqual({
            surface,
            language,
            languages,
            intl: language,
            numberFormat: language,
        });
    }
}
describe('country languages data', () => {
    it('has languages for every country code', () => {
        const missing = countryCodes.filter(code => !CountryLanguages_1.default[code]?.length);
        expect(missing).toEqual([]);
    });
    it('writes each entry as a Chrome language list', () => {
        for (const [code, choices] of Object.entries(CountryLanguages_1.default)) {
            for (const [languages, weight] of choices) {
                const tags = languages.split(',');
                expect({ code, ok: tags.every(tag => /^[a-z]{2,3}(-[A-Z]{2})?$/.test(tag)) }).toEqual({
                    code,
                    ok: true,
                });
                expect(Intl.getCanonicalLocales(tags)).toEqual(tags);
                expect(weight).toBeGreaterThan(0);
            }
        }
    });
    it('picks by share and gives an unknown country nothing', () => {
        expect((0, localeAndGeolocationFromIp_1.pickLocaleForCountry)('DE')).toBe('de-DE,de,en-US,en');
        expect((0, localeAndGeolocationFromIp_1.pickLocaleForCountry)('us')).toBe('en-US,en');
        expect((0, localeAndGeolocationFromIp_1.pickLocaleForCountry)('CH', () => 0)).toBe('de-CH,de,en-US,en');
        expect((0, localeAndGeolocationFromIp_1.pickLocaleForCountry)('CH', () => 0.99)).toBe('fr-CH,fr,en-US,en');
        expect((0, localeAndGeolocationFromIp_1.pickLocaleForCountry)('QQ')).toBeUndefined();
        expect((0, localeAndGeolocationFromIp_1.pickLocaleForCountry)(undefined)).toBeUndefined();
    });
    it('places a position within a few kilometres of the location', () => {
        for (let i = 0; i < 200; i += 1) {
            const position = (0, localeAndGeolocationFromIp_1.geolocationNear)(munich);
            const metersNorth = (position.latitude - munich.latitude) * 111_320;
            const metersEast = (position.longitude - munich.longitude) *
                111_320 *
                Math.cos((munich.latitude * Math.PI) / 180);
            expect(Math.hypot(metersNorth, metersEast)).toBeLessThan(3.05e3);
            expect(position.accuracy).toBeGreaterThanOrEqual(20);
            expect(position.accuracy).toBeLessThanOrEqual(100);
        }
        expect((0, localeAndGeolocationFromIp_1.geolocationNear)({ latitude: undefined, longitude: 11 })).toBeUndefined();
    });
});
describe('locale from the public IP of a session', () => {
    it('reports the country language everywhere when localeFromIp is on', async () => {
        const lookup = useResolver(() => munich);
        const { agent, page } = await openSession({ localeFromIp: true });
        expect(lookup).toHaveBeenCalledTimes(1);
        expect(agent.emulationProfile.locale).toBe('de-DE,de,en-US,en');
        const result = await page.evaluate(readLanguages);
        expectEverySurface(result, 'de-DE', ['de-DE', 'de', 'en-US', 'en']);
        const expectedHeader = 'de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7';
        expect(acceptLanguages).toEqual({
            document: expectedHeader,
            page: expectedHeader,
            worker: expectedHeader,
        });
    });
    it('can be turned on for every session', async () => {
        index_1.default.localeFromIp = true;
        useResolver(() => munich);
        const { agent } = await openSession({});
        expect(agent.emulationProfile.locale).toBe('de-DE,de,en-US,en');
    });
    it('changes nothing when the option is off', async () => {
        useResolver(() => munich);
        const { agent, page } = await openSession({});
        expect(agent.emulationProfile.locale).toBe('en-US,en');
        // the timezone still follows the IP
        expect(agent.emulationProfile.timezoneId).toBe('Europe/Berlin');
        const result = await page.evaluate(readLanguages);
        expectEverySurface(result, 'en-US', ['en-US', 'en']);
        expect(acceptLanguages.document).toBe('en-US,en;q=0.9');
    });
    it('keeps a locale chosen by the caller', async () => {
        useResolver(() => munich);
        const { agent, page } = await openSession({ localeFromIp: true, locale: 'fr-FR,fr' });
        expect(agent.emulationProfile.locale).toBe('fr-FR,fr');
        const result = await page.evaluate(readLanguages);
        expect(result.page.languages).toEqual(['fr-FR', 'fr']);
    });
    it.each([
        ['the lookup fails', () => Promise.reject(new Error('database is missing'))],
        ['the IP is not in the database', () => null],
        ['the country is unknown', () => ({ timezoneId: 'Europe/Berlin', countryCode: 'QQ' })],
    ])('keeps the default locale when %s', async (_name, lookupFn) => {
        useResolver(lookupFn);
        const { agent, page } = await openSession({ localeFromIp: true, geolocationFromIp: true });
        expect(agent.emulationProfile.locale).toBe('en-US,en');
        expect(agent.emulationProfile.geolocation).toBeUndefined();
        const result = await page.evaluate(readLanguages);
        expectEverySurface(result, 'en-US', ['en-US', 'en']);
    });
    it('never holds up a session when the lookup does not answer', async () => {
        index_1.default.geoIpLookupTimeoutMs = 100;
        useResolver(() => new Promise(() => null));
        const startedAt = Date.now();
        const { agent } = await openSession({ localeFromIp: true, geolocationFromIp: true });
        expect(Date.now() - startedAt).toBeLessThan(10e3);
        expect(agent.emulationProfile.locale).toBe('en-US,en');
    });
});
describe('geolocation from the public IP of a session', () => {
    const readPermission = `navigator.permissions.query({ name: 'geolocation' }).then(x => x.state)`;
    const readPosition = `new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }),
    error => reject(new Error(error.message)),
  ))`;
    it('emulates a nearby position without granting the permission', async () => {
        useResolver(() => munich);
        const { agent, page } = await openSession({ geolocationFromIp: true });
        const geolocation = agent.emulationProfile.geolocation;
        expect(geolocation).toBeTruthy();
        expect(Math.abs(geolocation.latitude - munich.latitude)).toBeLessThan(0.03);
        expect(Math.abs(geolocation.longitude - munich.longitude)).toBeLessThan(0.05);
        // the locale is separate
        expect(agent.emulationProfile.locale).toBe('en-US,en');
        expect(await page.evaluate(readPermission)).toBe('prompt');
        const { browserContext } = page;
        await browserContext.browser.devtoolsSession.send('Browser.grantPermissions', {
            permissions: ['geolocation'],
            browserContextId: browserContext.id,
        });
        expect(await page.evaluate(readPermission)).toBe('granted');
        expect(await page.evaluate(readPosition)).toEqual(geolocation);
    });
    it('keeps a geolocation chosen by the caller, and grants it as before', async () => {
        useResolver(() => munich);
        const { agent, page } = await openSession({
            geolocationFromIp: true,
            geolocation: { latitude: 10, longitude: 10, accuracy: 30 },
        });
        expect(agent.emulationProfile.geolocation).toEqual({
            latitude: 10,
            longitude: 10,
            accuracy: 30,
        });
        expect(await page.evaluate(readPermission)).toBe('granted');
    });
    it('does nothing when the option is off', async () => {
        useResolver(() => munich);
        const { agent } = await openSession({});
        expect(agent.emulationProfile.geolocation).toBeUndefined();
    });
});
//# sourceMappingURL=localeFromIp.test.js.map
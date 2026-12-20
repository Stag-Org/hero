"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const browser_fingerprints_1 = require("../plugins/browser-fingerprints");
const browser_fonts_1 = require("../plugins/browser-fonts");
const browser_speech_1 = require("../plugins/browser-speech");
const coherence_1 = require("../plugins/browser-fingerprints/lib/coherence");
const Plugin_1 = require("../lib/Plugin");
const testPlugins_1 = require("./testPlugins");
const userAgentId = 'mac-os-26--chrome-158-0';
// what the fingerprint page saves on a real Mac (Chrome 158, from the m4-pro reference)
function fingerprint(overrides = {}) {
    const components = {
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36',
        language: 'en-US',
        languages: ['en-US', 'en'],
        deviceMemory: 32,
        hardwareConcurrency: 14,
        screenResolution: [1920, 1080],
        availableScreenResolution: [1920, 1049],
        window: { outerWidth: 1200, outerHeight: 1049, innerWidth: 1200, innerHeight: 963 },
        timezoneOffset: 480,
        timezone: 'America/Los_Angeles',
        intl: { locale: 'en-US', timeZone: 'America/Los_Angeles', now: Date.UTC(2026, 11, 19) },
        jsHeapSizeLimit: 3760000000,
        webglVendorAndRenderer: 'Google Inc. (Apple)~ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro, Unspecified Version)',
        ...overrides,
    };
    const data = {
        originatedAt: '/browser-fingerprints/first',
        components: Object.entries(components).map(([key, value]) => ({ key, value })),
        browserHash: 'a',
        sessionHash: 'b',
    };
    return { userAgentId, data: [data, { ...data, originatedAt: '/browser-fingerprints/second' }] };
}
function fingerprintFlags(tested) {
    return (0, testPlugins_1.scoreAgainst)(browser_fingerprints_1.default, 'browser-fingerprints', [fingerprint()], tested).map(x => x.checkId);
}
test('a real browser passes every value agreement check', () => {
    expect(fingerprintFlags(fingerprint())).toEqual([]);
});
test.each([
    [
        'screen against available screen',
        { availableScreenResolution: [1920, 1200] },
        'coherence:screen.availWithinScreen:BooleanCheck',
    ],
    [
        'window against screen',
        { window: { outerWidth: 2400, outerHeight: 1049, innerWidth: 2400, innerHeight: 963 } },
        'coherence:window.withinScreen:BooleanCheck',
    ],
    [
        'headless window with no toolbar',
        { window: { outerWidth: 1200, outerHeight: 963, innerWidth: 1200, innerHeight: 963 } },
        'coherence:window.hasBrowserUi:BooleanCheck',
    ],
    [
        'memory Chrome never reports',
        { deviceMemory: 12 },
        'coherence:memory.deviceMemoryIsPowerOfTwo:BooleanCheck',
    ],
    ['heap limit', { jsHeapSizeLimit: 2190000000 }, 'coherence:memory.jsHeapSizeLimit:StringCheck'],
    [
        'Windows GPU under a macOS user agent',
        {
            webglVendorAndRenderer: 'Google Inc. (NVIDIA)~ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)',
        },
        'coherence:gpu.matchesOs:BooleanCheck',
    ],
    [
        'software rendering',
        {
            webglVendorAndRenderer: 'Google Inc. (Google)~ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
        },
        'coherence:gpu.matchesOs:BooleanCheck',
    ],
    [
        'GPU vendor against renderer',
        {
            webglVendorAndRenderer: 'Google Inc. (Intel)~ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro, Unspecified Version)',
        },
        'coherence:gpu.vendorMatchesRenderer:BooleanCheck',
    ],
    [
        'first language',
        { languages: ['de-DE', 'en-US'] },
        'coherence:languages.firstIsLanguage:BooleanCheck',
    ],
    [
        'Intl time zone against the offset',
        { intl: { locale: 'en-US', timeZone: 'Europe/Berlin', now: Date.UTC(2026, 11, 19) } },
        'coherence:intl.timeZoneMatchesOffset:BooleanCheck',
    ],
    [
        'Intl locale against the language',
        { intl: { locale: 'de-DE', timeZone: 'America/Los_Angeles', now: Date.UTC(2026, 11, 19) } },
        'coherence:intl.localeMatchesLanguage:BooleanCheck',
    ],
])('a mismatched %s fails', (_, overrides, checkId) => {
    expect(fingerprintFlags(fingerprint(overrides))).toEqual([checkId]);
});
test('checks wait for references that read the values', () => {
    // references collected with fingerprintjs2 have no window, intl or heap limit
    const older = fingerprint();
    older.data.forEach((x) => {
        x.components = x.components.filter((c) => !['window', 'intl', 'jsHeapSizeLimit'].includes(c.key));
    });
    const headless = fingerprint({
        window: { outerWidth: 1200, outerHeight: 963, innerWidth: 1200, innerHeight: 963 },
    });
    expect((0, testPlugins_1.scoreAgainst)(browser_fingerprints_1.default, 'browser-fingerprints', [older], headless)).toEqual([]);
});
test('a window with no outer size is not compared', () => {
    // BrowserStack's Windows machines report outerWidth and outerHeight 0
    const hidden = { outerWidth: 0, outerHeight: 0, innerWidth: 988, innerHeight: 605 };
    const reference = fingerprint({ window: hidden });
    const tested = fingerprint();
    expect((0, testPlugins_1.scoreAgainst)(browser_fingerprints_1.default, 'browser-fingerprints', [reference], tested)).toEqual([]);
});
test('time zone offsets count west of UTC as positive', () => {
    expect((0, coherence_1.offsetOfTimeZone)('America/Los_Angeles', Date.UTC(2026, 11, 19))).toBe(480);
    expect((0, coherence_1.offsetOfTimeZone)('America/Los_Angeles', Date.UTC(2026, 6, 1))).toBe(420);
    expect((0, coherence_1.offsetOfTimeZone)('Asia/Kolkata', Date.UTC(2026, 11, 19))).toBe(-330);
    expect((0, coherence_1.offsetOfTimeZone)('UTC', Date.UTC(2026, 11, 19))).toBe(0);
});
const macFonts = { userAgentId, data: { fonts: ['Arial', 'Helvetica Neue', 'Menlo'] } };
test("fonts must be the claimed operating system's", () => {
    expect((0, testPlugins_1.scoreAgainst)(browser_fonts_1.default, 'browser-fonts', [macFonts], macFonts)).toEqual([]);
    const linux = (0, testPlugins_1.clone)(macFonts);
    linux.data.fonts = ['Arial', 'Helvetica Neue', 'DejaVu Sans'];
    const flags = (0, testPlugins_1.scoreAgainst)(browser_fonts_1.default, 'browser-fonts', [macFonts], linux);
    expect(flags.map(x => [x.checkName === Plugin_1.extraCheckName ? 'extra' : 'missing', x.checkId])).toEqual([
        ['missing', 'font:Menlo:BooleanCheck'],
        ['extra', 'font:DejaVu Sans:Extra'],
    ]);
});
const macVoices = {
    userAgentId,
    data: {
        https: {
            voices: [
                {
                    default: true,
                    lang: 'en-US',
                    localService: true,
                    name: 'Samantha',
                    voiceURI: 'Samantha',
                },
                { default: false, lang: 'it-IT', localService: true, name: 'Alice', voiceURI: 'Alice' },
            ],
        },
    },
};
test("voices must be the claimed operating system's", () => {
    expect((0, testPlugins_1.scoreAgainst)(browser_speech_1.default, 'browser-speech', [macVoices], macVoices)).toEqual([]);
    const none = (0, testPlugins_1.clone)(macVoices);
    none.data.https.voices = [];
    expect((0, testPlugins_1.scoreAgainst)(browser_speech_1.default, 'browser-speech', [macVoices], none).map(x => x.checkId)).toEqual(['voices.any:BooleanCheck', 'voice:Samantha:StringCheck', 'voice:Alice:StringCheck']);
    const windows = (0, testPlugins_1.clone)(macVoices);
    windows.data.https.voices[1] = {
        default: false,
        lang: 'en-US',
        localService: true,
        name: 'Microsoft David - English (United States)',
        voiceURI: 'Microsoft David - English (United States)',
    };
    expect((0, testPlugins_1.scoreAgainst)(browser_speech_1.default, 'browser-speech', [macVoices], windows).map(x => x.checkId)).toEqual(['voice:Alice:StringCheck', 'voice:Microsoft David - English (United States):Extra']);
});
//# sourceMappingURL=coherence.test.js.map
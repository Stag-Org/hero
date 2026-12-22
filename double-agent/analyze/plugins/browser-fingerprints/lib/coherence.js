"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = createCoherenceChecks;
exports.osOfUserAgentId = osOfUserAgentId;
exports.rendererMatchesOs = rendererMatchesOs;
exports.offsetOfTimeZone = offsetOfTimeZone;
const BooleanCheck_1 = require("@double-agent/analyze/lib/checks/BooleanCheck");
const StringCheck_1 = require("@double-agent/analyze/lib/checks/StringCheck");
/**
 * Values that must agree with each other, as detectors check them (CreepJS, BotD): screen against window, memory
 * against the JavaScript heap limit, the GPU against the operating system, Intl against the time zone and
 * language. Each check is true on a real browser, so a reference profile turns it into a probe that expects true.
 * A check is made only when the profile has the values it needs (references collected before a value was read
 * don't have it), so the analyzer can't flag a check the references can't make.
 */
function createCoherenceChecks(profile) {
    const fingerprint = profile.data?.[0];
    if (!fingerprint)
        return [];
    const read = componentReader(fingerprint);
    const { userAgentId } = profile;
    const checks = [];
    const add = (path, value) => {
        if (value === undefined)
            return;
        checks.push(new BooleanCheck_1.default({ userAgentId }, { path: `coherence:${path}` }, value));
    };
    const [width, height] = read('screenResolution') ?? [];
    const [availWidth, availHeight] = read('availableScreenResolution') ?? [];
    if (width !== undefined && availWidth !== undefined) {
        add('screen.availWithinScreen', availWidth <= width && availHeight <= height);
    }
    const win = read('window');
    // Chrome reports an outer size of 0 for a window it doesn't show (BrowserStack's Windows machines do this), so
    // there's nothing to compare
    if (win?.outerWidth > 0 && win.outerHeight > 0 && availWidth !== undefined) {
        // a maximized window on Windows hangs 8 pixels past each edge of the available area
        const overhang = 16;
        add('window.withinScreen', win.outerWidth <= availWidth + overhang && win.outerHeight <= availHeight + overhang);
        add('window.innerWithinOuter', win.innerWidth <= win.outerWidth && win.innerHeight <= win.outerHeight);
        // headless Chrome has no toolbar, so its outer and inner heights are the same
        add('window.hasBrowserUi', win.outerHeight > win.innerHeight);
    }
    const deviceMemory = read('deviceMemory');
    if (typeof deviceMemory === 'number') {
        // Chrome rounds to a power of two
        add('memory.deviceMemoryIsPowerOfTwo', Number.isInteger(Math.log2(deviceMemory)));
    }
    const cores = read('hardwareConcurrency');
    if (typeof cores === 'number') {
        add('cores.isPositiveInteger', Number.isInteger(cores) && cores >= 1);
    }
    const heapLimit = read('jsHeapSizeLimit');
    if (typeof heapLimit === 'number') {
        // Chrome sets the limit from the machine's memory; it must be one a real browser of this kind has
        checks.push(new StringCheck_1.default({ userAgentId }, { path: 'coherence:memory.jsHeapSizeLimit' }, String(heapLimit)));
    }
    const gpu = read('webglVendorAndRenderer');
    const os = osOfUserAgentId(userAgentId);
    if (gpu && gpu !== 'not available' && !gpu.startsWith('error')) {
        const [vendor, renderer = ''] = gpu.split('~');
        add('gpu.matchesOs', rendererMatchesOs(renderer, os));
        add('gpu.vendorMatchesRenderer', vendorMatchesRenderer(vendor, renderer));
    }
    const languages = read('languages');
    const language = read('language');
    if (languages?.length && language)
        add('languages.firstIsLanguage', languages[0] === language);
    const intl = read('intl');
    const timezoneOffset = read('timezoneOffset');
    const intlOffset = intl?.timeZone && intl.now ? offsetOfTimeZone(intl.timeZone, intl.now) : undefined;
    if (intlOffset !== undefined && typeof timezoneOffset === 'number') {
        add('intl.timeZoneMatchesOffset', intlOffset === timezoneOffset);
    }
    if (intl?.locale && language) {
        add('intl.localeMatchesLanguage', primaryLanguage(intl.locale) === primaryLanguage(language));
    }
    return checks;
}
function componentReader(fingerprint) {
    const byKey = new Map(fingerprint.components.map(x => [x.key, x.value]));
    return (key) => byKey.get(key);
}
function osOfUserAgentId(userAgentId) {
    if (userAgentId.startsWith('mac-os'))
        return 'mac';
    if (userAgentId.startsWith('windows'))
        return 'windows';
    if (userAgentId.startsWith('linux') || userAgentId.startsWith('ubuntu'))
        return 'linux';
    return 'other';
}
/**
 * Chrome draws WebGL with ANGLE, which uses Metal on macOS and Direct3D on Windows. SwiftShader (software) is
 * what Chrome uses with no GPU; Chrome has needed a flag for it since version 137, so no ordinary user has it.
 */
function rendererMatchesOs(renderer, os) {
    if (/SwiftShader/i.test(renderer))
        return false;
    if (os === 'mac')
        return /Metal Renderer|OpenGL Engine/.test(renderer);
    if (os === 'windows')
        return /Direct3D|D3D(9|11)/.test(renderer);
    if (os === 'linux')
        return /OpenGL|Vulkan|Mesa/i.test(renderer);
    return true;
}
// "Google Inc. (Apple)" with "ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro, ...)"
function vendorMatchesRenderer(vendor, renderer) {
    const vendorName = vendor.match(/\(([^)]+)\)/)?.[1];
    const rendererVendor = renderer.match(/^ANGLE \(([^,]+),/)?.[1];
    if (!vendorName || !rendererVendor)
        return true;
    return vendorName === rendererVendor;
}
// minutes, the way Date.prototype.getTimezoneOffset counts them (west of UTC is positive)
function offsetOfTimeZone(timeZone, at) {
    try {
        const name = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
            .formatToParts(new Date(at))
            .find(x => x.type === 'timeZoneName')?.value;
        const match = name?.match(/GMT([+-])(\d{2}):(\d{2})/);
        if (!match)
            return name === 'GMT' ? 0 : undefined;
        const minutes = Number(match[2]) * 60 + Number(match[3]);
        return match[1] === '+' && minutes ? -minutes : minutes;
    }
    catch {
        return undefined;
    }
}
function primaryLanguage(locale) {
    return locale.split('-')[0].toLowerCase();
}
//# sourceMappingURL=coherence.js.map
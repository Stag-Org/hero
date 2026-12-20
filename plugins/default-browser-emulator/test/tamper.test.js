"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * Can a page tell that a built-in function was replaced (#46)? The probe in assets/tamperProbes.ts inspects every
 * getter, setter and method a page or worker can reach, the way bot detectors look for "lies".
 *
 * Chrome itself sets the values it has a native control for, so those functions are not replaced and the probe must
 * not flag them: the user agent in pages and frames, cores in workers, and the network RTT. The other replacements
 * are listed in the test output; the emulator's README says why each one is still a script (cores and platform stay
 * in pages because a removed frame's navigator reports the host's values).
 */
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const browserUtils_1 = require("@stag-org/unblocked-agent-testing/browserUtils");
const Pool_1 = require("@stag-org/unblocked-agent/lib/Pool");
const Location_1 = require("@stag-org/unblocked-specification/agent/browser/Location");
const index_1 = require("../index");
const Devices_1 = require("../lib/Devices");
const mediaAnswers_1 = require("../lib/helpers/mediaAnswers");
const mediaTypes_1 = require("../lib/helpers/mediaTypes");
const tamperProbes_1 = require("./assets/tamperProbes");
const logger = unblocked_agent_testing_1.TestLogger.forTest(module);
const chromeMajor = Number(index_1.defaultBrowserEngine.version.major);
// Chrome reports the network RTT natively from 142 (lib/helpers/setNativeDeviceOverrides)
const nativeRtt = chromeMajor >= 142;
// Chrome before 139 can't set every client hint natively, so navigator.userAgentData comes from the injected script
// (lib/loadDomOverrides canDevtoolsSetEveryClientHint); the weekly Chrome 130 and 135 runs go that way
const nativeClientHints = chromeMajor >= 139;
// lib/helpers/mediaAnswers: what the emulated machine answers about media (#269)
const mediaAnswerFunctions = [
    'AudioDecoder.isConfigSupported',
    'AudioEncoder.isConfigSupported',
    'MediaCapabilities.prototype.decodingInfo',
    'MediaCapabilities.prototype.encodingInfo',
    'VideoDecoder.isConfigSupported',
    'VideoEncoder.isConfigSupported',
];
let server;
beforeAll(async () => {
    server = await unblocked_agent_testing_1.Helpers.runHttpsServer((req, res) => {
        if (req.url.startsWith('/tamper/worker.js')) {
            res.writeHead(200, { 'content-type': 'application/javascript' });
            return res.end((0, tamperProbes_1.tamperProbeWorkerScript)());
        }
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<html><body><h1>tamper probe</h1></body></html>');
    }, true);
});
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
async function probe(pool, userAgentSelector) {
    const agent = pool.createAgent({
        logger,
        customEmulatorConfig: userAgentSelector ? { userAgentSelector } : undefined,
    });
    try {
        const page = await agent.newPage();
        await page.goto(`${server.baseUrl}/tamper/page`);
        await page.waitForLoad(Location_1.LoadStatus.DomContentLoaded);
        const reports = await page.evaluate((0, tamperProbes_1.tamperProbePageScript)('/tamper/worker.js'));
        // the profile's data says which values differ from Chrome on Linux; the Chrome 130 and 135 data (collected
        // before WebGPU reached Linux) has no preferred canvas format
        const domPolyfill = agent.plugins.instances[0]?.data?.domPolyfill;
        const modifiesCanvasFormat = JSON.stringify(domPolyfill?.modify ?? []).includes('getPreferredCanvasFormat');
        const profile = agent.emulationProfile;
        const patchesHeapSizeLimit = !!profile.deviceProfile &&
            (0, Devices_1.needsHeapSizeLimitPatch)(profile.deviceProfile.maxHeapSize, Number(profile.browserEngine.fullVersion.split('.')[0]));
        // data built from references that recorded media answers (Chrome 158 and later) replaces the media questions
        const codecs = agent.plugins.instances[0]?.data?.codecs;
        const answersMedia = !!(0, mediaAnswers_1.default)(codecs);
        // the media types it plays and records, and the codecs WebRTC sends (#282)
        const answersMediaTypes = !!(0, mediaTypes_1.default)(codecs);
        const answersWebRtcCodecs = Array.isArray(codecs?.webRtcAudioCodecs) || Array.isArray(codecs?.webRtcVideoCodecs);
        // data built from Linux worker dumps (#271) gives workers the emulated system's objects
        const polyfillsWorkers = !!agent.plugins.instances[0]?.data?.workerDomPolyfill;
        return {
            ...reports,
            patchesHeapSizeLimit,
            modifiesCanvasFormat,
            answersMedia,
            answersMediaTypes,
            answersWebRtcCodecs,
            polyfillsWorkers,
        };
    }
    finally {
        await agent.close();
    }
}
function summary(report) {
    const lines = report.findings.map(x => `  ${x.name}: ${x.failed.join(', ')}`);
    for (const [object, keys] of Object.entries(report.ownProperties)) {
        lines.push(`  own properties on ${object}: ${keys.join(', ')}`);
    }
    return `${report.scope}: ${report.checkedFunctions} functions, ${report.findings.length} flagged\n${lines.join('\n')}`;
}
// Linux only, like coherence.test.ts: the probe walks every interface, and the clean run must find nothing
const describeOnLinux = process.platform === 'linux' ? describe : describe.skip;
describeOnLinux('a Chrome with no emulator', () => {
    let reports;
    beforeAll(async () => {
        const pool = new Pool_1.default({ defaultBrowserEngine: browserUtils_1.defaultBrowserEngine });
        unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
        await pool.start();
        reports = await probe(pool);
    });
    test('has nothing for the probe to flag', () => {
        expect(reports.page.checkedFunctions).toBeGreaterThan(1000);
        expect(reports.worker.checkedFunctions).toBeGreaterThan(200);
        expect(summary(reports.page)).toBe(summary({ ...reports.page, findings: [], ownProperties: {} }));
        expect(summary(reports.worker)).toBe(summary({ ...reports.worker, findings: [], ownProperties: {} }));
    });
});
describeOnLinux('a session with the default emulator', () => {
    let reports;
    beforeAll(async () => {
        const pool = new Pool_1.default({ plugins: [index_1.default] });
        unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
        await pool.start();
        // one operating system, so the list of expected findings is fixed (macOS adds BarcodeDetector and availTop)
        // pinned to the default Chrome: with another Chrome installed (the weekly older-Chrome runs) a selector without
        // a version picks any of them
        reports = await probe(pool, `~ chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1} & mac = 15`);
        // eslint-disable-next-line no-console
        console.log(`Replaced functions a page can detect:\n${summary(reports.page)}\n${summary(reports.worker)}`);
    });
    test('replaces none of the values Chrome sets natively', () => {
        const rtt = nativeRtt ? ['NetworkInformation.prototype.rtt'] : [];
        const pageNative = ['Navigator.prototype.userAgent', 'Navigator.prototype.appVersion', ...rtt];
        const workerNative = ['WorkerNavigator.prototype.hardwareConcurrency', ...rtt];
        const flagged = (report, names) => report.findings
            .filter(x => names.some(name => x.name.startsWith(`${name} `)))
            .map(x => `${x.name}: ${x.failed.join(', ')}`);
        expect(flagged(reports.page, pageNative)).toEqual([]);
        expect(flagged(reports.worker, workerNative)).toEqual([]);
    });
    // #98: each of these is still a JavaScript function, because Chrome has no control for what it emulates. V8 prints
    // a JavaScript function's own source in the `class extends` error. A Proxy of the native function would print the
    // native source there, but an object whose prototype is a Proxy names its stack frames "Object.x", which CreepJS
    // tests on every function (`Object.create(fn).toString()`, the toStringFrame check), so they stay functions.
    // Everything else the probe checks must pass. A fix that removes a replacement shrinks these lists.
    test('flags only the replacements Chrome has no control for, and only for class extends', () => {
        const onlyClassExtends = (report) => report.findings.filter(x => x.failed.join() !== 'classExtends').map(x => x.name);
        expect(onlyClassExtends(reports.page)).toEqual([]);
        expect(onlyClassExtends(reports.worker)).toEqual([]);
        const names = (report) => report.findings.map(x => x.name.replace(/^WebGL2RenderingContext/, 'WebGLRenderingContext'));
        const shared = [
            // UnhandledErrorsAndRejections: Hero prevents the default of uncaught errors
            'Event.prototype.defaultPrevented (get)',
            'Event.prototype.preventDefault',
            'Event.prototype.returnValue (get)',
            // hides the other replacements
            'Function.prototype.toString',
            // storage quota of the emulated disk
            'StorageManager.prototype.estimate',
            // the emulated GPU
            'WebGLRenderingContext.prototype.getExtension',
            'WebGLRenderingContext.prototype.getParameter',
            'WebGLRenderingContext.prototype.getShaderPrecisionFormat',
            'WebGLShaderPrecisionFormat.prototype.precision (get)',
            'WebGLShaderPrecisionFormat.prototype.rangeMax (get)',
            'WebGLShaderPrecisionFormat.prototype.rangeMin (get)',
            'WebGLRenderingContext.prototype.getSupportedExtensions',
        ];
        // what Chrome before 142 (rtt) and before 139 (client hints) has no native control for, in pages and workers
        const olderChromeReplacements = [
            ...(nativeRtt ? [] : ['NetworkInformation.prototype.rtt (get)']),
            ...(nativeClientHints
                ? []
                : [
                    'NavigatorUAData.prototype.brands (get)',
                    'NavigatorUAData.prototype.getHighEntropyValues',
                    'NavigatorUAData.prototype.mobile (get)',
                    'NavigatorUAData.prototype.platform (get)',
                    'NavigatorUAData.prototype.toJSON',
                ]),
        ];
        const expectedPage = [
            ...shared,
            'Event.prototype.returnValue (set)',
            // polyfill: macOS has BarcodeDetector, Chrome on Linux only behind a flag (lib/helpers/linuxFlaggedFeatures)
            'BarcodeDetector.getSupportedFormats',
            'BarcodeDetector.prototype.detect',
            // a Mac has a Bluetooth adapter, a Linux server doesn't
            'Bluetooth.prototype.getAvailability',
            // put the polyfill's global where macOS has it in the key order
            'Object.getOwnPropertyDescriptors',
            'Object.getOwnPropertyNames',
            'Object.keys',
            // macOS and Windows prefer bgra8unorm, Linux rgba8unorm
            ...(reports.modifiesCanvasFormat ? ['GPU.prototype.getPreferredCanvasFormat'] : []),
            // the emulated machine's media answers (#269)
            ...(reports.answersMedia ? mediaAnswerFunctions : []),
            // and the media types it plays and records, and the codecs WebRTC sends (#282)
            ...(reports.answersMediaTypes
                ? ['HTMLMediaElement.prototype.canPlayType', 'MediaRecorder.isTypeSupported']
                : []),
            ...(reports.answersWebRtcCodecs ? ['RTCRtpSender.getCapabilities'] : []),
            // emulated camera and microphone ids
            'MediaDevices.prototype.enumerateDevices',
            // emulated memory (the heap size limit only on a machine whose own limit rounds differently)
            ...(reports.patchesHeapSizeLimit ? ['MemoryInfo.prototype.jsHeapSizeLimit (get)'] : []),
            'Navigator.prototype.deviceMemory (get)',
            // a frame removed from its page reports the host's cores and platform (#46)
            'Navigator.prototype.hardwareConcurrency (get)',
            'Navigator.prototype.platform (get)',
            // the emulated screen's work area and colour depth
            'Screen.prototype.availHeight (get)',
            'Screen.prototype.availTop (get)',
            'Screen.prototype.availWidth (get)',
            'Screen.prototype.colorDepth (get)',
            'Screen.prototype.pixelDepth (get)',
            // the profile's voices
            'SpeechSynthesis.prototype.getVoices',
            ...olderChromeReplacements,
        ];
        // Chrome's user agent override doesn't reach workers (#46)
        const expectedWorker = [
            ...shared,
            'WorkerNavigator.prototype.appVersion (get)',
            'WorkerNavigator.prototype.deviceMemory (get)',
            'WorkerNavigator.prototype.platform (get)',
            'WorkerNavigator.prototype.userAgent (get)',
            // the worker polyfill (#271): macOS workers have BarcodeDetector, put where macOS has it in the key order
            ...(reports.polyfillsWorkers
                ? [
                    'BarcodeDetector.getSupportedFormats',
                    'BarcodeDetector.prototype.detect',
                    'Object.getOwnPropertyDescriptors',
                    'Object.getOwnPropertyNames',
                    'Object.keys',
                ]
                : []),
            // WebCodecs isn't there yet when Hero's worker scripts run in a dedicated worker, so only these (#269)
            ...(reports.answersMedia
                ? ['MediaCapabilities.prototype.decodingInfo', 'MediaCapabilities.prototype.encodingInfo']
                : []),
            ...olderChromeReplacements,
        ];
        expect([...new Set(names(reports.page))].sort()).toEqual(expectedPage.sort());
        expect([...new Set(names(reports.worker))].sort()).toEqual(expectedWorker.sort());
    });
    test('leaves no own properties on navigator, screen and the like', () => {
        expect(reports.page.ownProperties).toEqual({});
        expect(reports.worker.ownProperties).toEqual({});
    });
});
//# sourceMappingURL=tamper.test.js.map
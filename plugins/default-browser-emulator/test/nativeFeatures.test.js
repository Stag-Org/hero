"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * On Linux, Chrome keeps Web Bluetooth and Web Share behind a flag that Windows and macOS Chrome have on. Hero turns
 * them on (lib/helpers/linuxFlaggedFeatures), so pages get Chrome's own interfaces instead of JavaScript polyfills a
 * page can tell apart (#98).
 */
const Fs = require("fs");
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const Pool_1 = require("@stag-org/unblocked-agent/lib/Pool");
const Location_1 = require("@stag-org/unblocked-specification/agent/browser/Location");
const index_1 = require("../index");
const linuxFlaggedFeatures_1 = require("../lib/helpers/linuxFlaggedFeatures");
const configureBrowserLaunchArgs_1 = require("../lib/helpers/configureBrowserLaunchArgs");
const logger = unblocked_agent_testing_1.TestLogger.forTest(module);
let server;
let pool;
const readFeatures = `({
  bluetooth: typeof navigator.bluetooth,
  share: typeof navigator.share,
  canShare: typeof navigator.canShare,
  barcodeDetector: typeof BarcodeDetector,
})`;
beforeAll(async () => {
    server = await unblocked_agent_testing_1.Helpers.runHttpsServer((req, res) => {
        if (req.url.startsWith('/native/worker.js')) {
            res.writeHead(200, { 'content-type': 'application/javascript' });
            return res.end(`postMessage(${readFeatures});`);
        }
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<html><body><h1>native features</h1></body></html>');
    }, true);
    pool = new Pool_1.default({ plugins: [index_1.default] });
    unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
    await pool.start();
});
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
test('turns the features on in Chrome on Linux only', () => {
    const engine = index_1.default.default();
    engine.launchArguments.length = 0;
    (0, configureBrowserLaunchArgs_1.configureBrowserLaunchArgs)(engine, {});
    const flag = engine.launchArguments.find(x => x.startsWith('--enable-blink-features='));
    if (process.platform === 'linux') {
        expect(flag).toBe(`--enable-blink-features=${linuxFlaggedFeatures_1.linuxFlaggedFeatures.map(x => x.feature).join(',')}`);
    }
    else {
        expect(flag).toBeUndefined();
    }
});
const describeOnLinux = process.platform === 'linux' ? describe : describe.skip;
describeOnLinux.each([
    ['macOS', '~ mac = 15', true],
    ['Windows', '~ windows = 11', false],
])('a %s session', (_name, userAgentSelector, isMac) => {
    let result;
    let recordedPolicy;
    beforeAll(async () => {
        const agent = pool.createAgent({ logger, customEmulatorConfig: { userAgentSelector } });
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
        const page = await agent.newPage();
        await page.goto(`${server.baseUrl}/native/page`);
        await page.waitForLoad(Location_1.LoadStatus.DomContentLoaded);
        result = await page.evaluate(`(async () => {
      const worker = await new Promise((resolve, reject) => {
        const w = new Worker('/native/worker.js');
        w.onmessage = event => resolve(event.data);
        w.onerror = event => reject(new Error(event.message));
      });
      const getter = Object.getOwnPropertyDescriptor(Navigator.prototype, 'bluetooth').get;
      let classExtends = '';
      try {
        class X extends Bluetooth.prototype.requestDevice {}
      } catch (error) {
        classExtends = error.message;
      }
      return {
        page: ${readFeatures},
        worker,
        sources: [getter, Bluetooth.prototype.requestDevice, Navigator.prototype.share].map(x =>
          Function.prototype.toString.call(x),
        ),
        classExtends,
        features: document.featurePolicy.features(),
        allowedFeatures: document.featurePolicy.allowedFeatures(),
        getAvailability: await navigator.bluetooth.getAvailability(),
        barcodeFormatsIsArray:
          typeof BarcodeDetector === 'function'
            ? Array.isArray(await BarcodeDetector.getSupportedFormats())
            : null,
      };
    })()`);
        // what the profile recorded on its own operating system
        const dataDir = agent.plugins.instances[0].data.osDataDir;
        const polyfill = JSON.parse(Fs.readFileSync(`${dataDir}/dom-polyfill-when-runtime-linux.json`, 'utf8'));
        recordedPolicy = {};
        for (const item of polyfill.modify) {
            if (item.path === 'window.FeaturePolicy.prototype.features') {
                recordedPolicy.features = item.property.slice(1, -1).split(',');
            }
            if (item.path === 'window.FeaturePolicy.prototype.allowedFeatures') {
                recordedPolicy.allowedFeatures = item.property.slice(1, -1).split(',');
            }
        }
    });
    test('has Chrome’s own Bluetooth and Web Share, in pages', () => {
        expect(result.page.bluetooth).toBe('object');
        expect(result.page.share).toBe('function');
        expect(result.page.canShare).toBe('function');
        expect(result.sources).toEqual([
            'function get bluetooth() { [native code] }',
            'function requestDevice() { [native code] }',
            'function share() { [native code] }',
        ]);
        // a polyfill prints its own source here
        expect(result.classExtends).toBe('Class extends value function requestDevice() { [native code] } is not a constructor or null');
        // a Linux server has no Bluetooth adapter; a Mac has one
        expect(result.getAvailability).toBe(isMac);
    });
    test(`${isMac ? 'has' : 'has no'} BarcodeDetector, and nothing new in workers`, () => {
        // BarcodeDetector stays a polyfill: macOS only, which a flag for the whole browser can't follow
        expect(result.page.barcodeDetector).toBe(isMac ? 'function' : 'undefined');
        // the recorded answer is replayed as an array, as Chrome resolves it (#175)
        expect(result.barcodeFormatsIsArray).toBe(isMac ? true : null);
        // Chrome exposes neither in workers
        expect(result.worker.bluetooth).toBe('undefined');
        expect(result.worker.share).toBe('undefined');
        expect(result.worker.canShare).toBe('undefined');
    });
    test('reports the permissions policy lists the profile recorded', () => {
        if (recordedPolicy.features)
            expect(result.features).toEqual(recordedPolicy.features);
        if (recordedPolicy.allowedFeatures) {
            expect(result.allowedFeatures).toEqual(recordedPolicy.allowedFeatures);
        }
    });
});
//# sourceMappingURL=nativeFeatures.test.js.map
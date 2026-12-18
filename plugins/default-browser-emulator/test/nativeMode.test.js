"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * Native mode (#45): a session that claims to be the machine Hero runs on, with the Chrome that runs. Compared with
 * the same Chrome started with no emulator at all.
 */
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const browserUtils_1 = require("@stag-org/unblocked-agent-testing/browserUtils");
const Pool_1 = require("@stag-org/unblocked-agent/lib/Pool");
const Location_1 = require("@stag-org/unblocked-specification/agent/browser/Location");
const index_1 = require("../index");
const tamperProbes_1 = require("./assets/tamperProbes");
const nativeEmulation_1 = require("../lib/helpers/nativeEmulation");
const configureSessionTls_1 = require("../lib/helpers/configureSessionTls");
const configureBrowserLaunchArgs_1 = require("../lib/helpers/configureBrowserLaunchArgs");
const logger = unblocked_agent_testing_1.TestLogger.forTest(module);
const chromeMajor = Number(browserUtils_1.defaultBrowserEngine.fullVersion.split('.')[0]);
const isHeadedRun = !!process.env.ULX_DISPLAY_MODE && process.env.ULX_DISPLAY_MODE !== 'headless';
let server;
const requestHeaders = {};
// what a page reads about the browser and the machine, in a page, an iframe and a worker
const readIdentity = `(async () => {
  const uaData = navigator.userAgentData;
  return {
    userAgent: navigator.userAgent,
    appVersion: navigator.appVersion,
    platform: navigator.platform,
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: navigator.deviceMemory,
    languages: navigator.languages,
    brands: uaData && uaData.brands,
    highEntropy: uaData && await uaData.getHighEntropyValues([
      'architecture', 'bitness', 'formFactors', 'fullVersionList', 'model', 'platformVersion', 'uaFullVersion', 'wow64',
    ]),
    screen: typeof screen === 'undefined' ? null : [screen.width, screen.height, screen.availWidth, screen.availHeight, screen.colorDepth, devicePixelRatio],
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    locale: Intl.DateTimeFormat().resolvedOptions().locale,
    webgl: (() => {
      if (typeof OffscreenCanvas === 'undefined') return null;
      const gl = new OffscreenCanvas(1, 1).getContext('webgl');
      const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
      return info ? [gl.getParameter(info.UNMASKED_VENDOR_WEBGL), gl.getParameter(info.UNMASKED_RENDERER_WEBGL)] : null;
    })(),
  };
})()`;
beforeAll(async () => {
    server = await unblocked_agent_testing_1.Helpers.runHttpsServer((req, res) => {
        requestHeaders[req.url] = req.rawHeaders;
        if (req.url.startsWith('/native/worker.js')) {
            res.writeHead(200, { 'content-type': 'application/javascript' });
            return res.end(`(${readIdentity}).then(x => postMessage(x));`);
        }
        if (req.url.startsWith('/native/tamper-worker.js')) {
            res.writeHead(200, { 'content-type': 'application/javascript' });
            return res.end((0, tamperProbes_1.tamperProbeWorkerScript)());
        }
        if (req.url.startsWith('/native/frame')) {
            res.writeHead(200, { 'content-type': 'text/html' });
            return res.end('<html><body>frame</body></html>');
        }
        res.writeHead(200, { 'content-type': 'text/html', 'accept-ch': 'Sec-CH-UA-Full-Version-List' });
        res.end('<html><body><iframe id="frame" src="/native/frame"></iframe></body></html>');
    }, true);
});
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
async function readSession(pool, options, path) {
    const agent = pool.createAgent({ logger, options });
    unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
    const page = await agent.newPage();
    await page.goto(`${server.baseUrl}/native/${path}`);
    await page.waitForLoad(Location_1.LoadStatus.AllContentLoaded);
    const pageIdentity = await page.evaluate(readIdentity);
    const frame = await page.evaluate(`document.getElementById('frame').contentWindow.eval(${JSON.stringify(readIdentity)})`);
    const worker = await page.evaluate(`new Promise(resolve => {
    new Worker('/native/worker.js').onmessage = event => resolve(event.data);
  })`);
    const tamper = await page.evaluate((0, tamperProbes_1.tamperProbePageScript)('/native/tamper-worker.js'));
    await agent.close();
    return { page: pageIdentity, frame, worker, tamper };
}
describe('a native session', () => {
    let native;
    let plain;
    beforeAll(async () => {
        const nativePool = new Pool_1.default({ plugins: [index_1.default] });
        unblocked_agent_testing_1.Helpers.onClose(() => nativePool.close(), true);
        await nativePool.start();
        native = await readSession(nativePool, { emulation: 'native' }, 'native-page');
        const plainPool = new Pool_1.default({ defaultBrowserEngine: browserUtils_1.defaultBrowserEngine });
        unblocked_agent_testing_1.Helpers.onClose(() => plainPool.close(), true);
        await plainPool.start();
        plain = await readSession(plainPool, {}, 'plain-page');
    }, 60e3);
    test('reports what the same Chrome reports with no emulator, without "HeadlessChrome"', () => {
        expect(native.page.userAgent).not.toContain('Headless');
        expect(native.page.userAgent).toBe(plain.page.userAgent.replace('HeadlessChrome/', 'Chrome/'));
        expect(native.page.appVersion).toBe(plain.page.appVersion.replace('HeadlessChrome/', 'Chrome/'));
        for (const key of Object.keys(plain.page)) {
            if (key === 'userAgent' || key === 'appVersion')
                continue;
            let expected = plain.page[key];
            // Chrome before 139 can't take formFactors in a user agent override, so headless native mode reports none
            // (the weekly Chrome 130 and 135 runs); MIGRATING.md says so
            if (key === 'highEntropy' && chromeMajor < 139 && !isHeadedRun) {
                expected = { ...expected, formFactors: [] };
            }
            expect({ key, value: native.page[key] }).toEqual({ key, value: expected });
        }
    });
    test('is the same in a page, an iframe and a worker', () => {
        expect(native.frame).toEqual(native.page);
        const { webgl: _pageWebgl, screen: _pageScreen, ...page } = native.page;
        const { webgl: _workerWebgl, screen: _workerScreen, ...worker } = native.worker;
        expect(worker).toEqual(page);
        expect(native.worker.webgl).toEqual(native.page.webgl);
    });
    test('sends Chrome headers without "HeadlessChrome"', () => {
        const headers = requestHeaders['/native/native-page'];
        const userAgent = headers[headers.findIndex(x => x.toLowerCase() === 'user-agent') + 1];
        expect(userAgent).toBe(native.page.userAgent);
        const platform = headers[headers.findIndex(x => x.toLowerCase() === 'sec-ch-ua-platform') + 1];
        expect(platform).toBe(`"${native.page.highEntropy.platform}"`);
    });
    test('installs no script a page can find', () => {
        expect(native.tamper.page.findings).toEqual([]);
        expect(native.tamper.worker.findings).toEqual([]);
        expect(native.tamper.page.ownProperties).toEqual({});
    });
});
describe('an emulating session', () => {
    test('still emulates by default', async () => {
        const pool = new Pool_1.default({ plugins: [index_1.default] });
        unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
        await pool.start();
        const agent = pool.createAgent({
            logger,
            customEmulatorConfig: { userAgentSelector: '~ windows = 11' },
        });
        unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
        const page = await agent.newPage();
        await page.goto(`${server.baseUrl}/native/emulated-page`);
        expect(await page.evaluate('navigator.platform')).toBe('Win32');
    });
    test('does not share a Chrome with a native session that has other flags', async () => {
        const pool = new Pool_1.default({ plugins: [index_1.default], maxConcurrentAgentsPerBrowser: 10 });
        unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
        await pool.start();
        const emulating = pool.createAgent({ logger });
        const emulatingAgain = pool.createAgent({ logger });
        const nativeAgent = pool.createAgent({ logger, options: { emulation: 'native' } });
        unblocked_agent_testing_1.Helpers.needsClosing.push(emulating, emulatingAgain, nativeAgent);
        await emulating.open();
        await emulatingAgain.open();
        await nativeAgent.open();
        expect(emulatingAgain.browserContext.browser).toBe(emulating.browserContext.browser);
        const nativeBrowser = nativeAgent.browserContext.browser;
        // on Linux, an emulating Chrome gets Linux-only feature flags that a native one doesn't
        if (process.platform === 'linux') {
            expect(nativeBrowser).not.toBe(emulating.browserContext.browser);
        }
        expect(nativeBrowser.engine.launchArguments.join(' ')).not.toContain('WebBluetooth');
    });
});
describe('native mode helpers', () => {
    test('the user agent Chrome sends on each operating system', () => {
        expect((0, nativeEmulation_1.hostUserAgentString)('158', 'linux')).toBe('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36');
        expect((0, nativeEmulation_1.hostUserAgentString)('158', 'win32')).toContain('(Windows NT 10.0; Win64; x64)');
        expect((0, nativeEmulation_1.hostUserAgentString)('158', 'darwin')).toContain('(Macintosh; Intel Mac OS X 10_15_7)');
    });
    test("TLS follows the running Chrome's version", () => {
        const browserEngine = index_1.default.default();
        const userAgentOption = (0, nativeEmulation_1.hostUserAgentOption)(browserEngine);
        const settings = {};
        (0, configureSessionTls_1.default)({ userAgentOption }, settings);
        expect(settings.tlsClientHelloId).toBe(`chrome-${browserEngine.fullVersion.split('.')[0]}`);
        expect(settings.proxyUseragent).toBe((0, nativeEmulation_1.hostUserAgentString)(browserEngine.fullVersion.split('.')[0]));
    });
    test('a Linux machine reports no platform version', () => {
        expect((0, nativeEmulation_1.getHostOperatingSystem)('linux')).toMatchObject({
            platform: 'Linux',
            platformVersion: '',
        });
    });
    test('Chrome keeps Web Bluetooth and Web Share off on Linux', () => {
        const engine = index_1.default.default();
        engine.launchArguments.length = 0;
        (0, configureBrowserLaunchArgs_1.configureBrowserLaunchArgs)(engine, { emulation: 'native' });
        expect(engine.launchArguments.some(x => x.startsWith('--enable-blink-features='))).toBe(false);
    });
});
//# sourceMappingURL=nativeMode.test.js.map
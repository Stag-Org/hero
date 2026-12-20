"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * A session created with `allowExternalDriver` hands its browser to another CDP client (#55). Patchright, the
 * Playwright build that leaves the Runtime domain off, attaches to `hero.getCdpEndpoint()` and opens its own page in
 * the browser's default context, where the session runs. That page must carry the session's identity, and its
 * requests must go through Hero's network layer (Hero's TLS and HTTP/2 fingerprint).
 *
 * The leak-probe checks are part of the Stealth Score tests, so they only run with HERO_STEALTH_SCORE=1 on Linux,
 * like stealthLeaks.test.ts.
 */
const hero_testing_1 = require("@stag-org/hero-testing");
const hero_core_1 = require("@stag-org/hero-core");
const leakProbes_1 = require("@stag-org/default-browser-emulator/test/assets/leakProbes");
const patchright_1 = require("patchright");
const http = require("http");
const Os = require("os");
const describeLeaksOnLinux = process.env.HERO_STEALTH_SCORE === '1' && process.platform === 'linux' ? describe : describe.skip;
let httpsServer;
const requests = [];
// identity values, read in the page's main world (Hero's overrides exist only there)
function readIdentity() {
    return {
        userAgent: navigator.userAgent,
        platform: navigator.platform,
        uaPlatform: navigator.userAgentData?.platform,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        hardwareConcurrency: navigator.hardwareConcurrency,
        screenWidth: screen.width,
        webdriver: navigator.webdriver,
    };
}
async function connect(hero) {
    const endpoint = await hero.getCdpEndpoint();
    const browser = await patchright_1.chromium.connectOverCDP(endpoint);
    hero_testing_1.Helpers.onClose(() => browser.close().catch(() => null));
    return browser;
}
async function readProbes(page) {
    // locator reads run in Patchright's utility world, so they don't disturb the probes
    let text = '';
    for (let i = 0; i < 50 && !text; i += 1) {
        text = (await page.locator('#out').textContent()) ?? '';
        if (!text)
            await new Promise(resolve => setTimeout(resolve, 100));
    }
    return JSON.parse(text);
}
beforeAll(async () => {
    httpsServer = await hero_testing_1.Helpers.runHttpsServer((req, res) => {
        const url = new URL(req.url ?? '/', 'https://localhost');
        requests.push({
            path: url.pathname,
            userAgent: req.headers['user-agent'] ?? '',
            platformHint: req.headers['sec-ch-ua-platform'],
        });
        const send = (type, body) => {
            res.writeHead(200, { 'content-type': type });
            res.end(body);
        };
        if (url.pathname === '/leaks')
            return send('text/html', (0, leakProbes_1.leakProbePage)({}));
        if (url.pathname === '/leaks-frame') {
            return send('text/html', (0, leakProbes_1.leakProbeFrame)(url.searchParams.get('role')));
        }
        if (url.pathname === '/leaks-sw.js')
            return send('text/javascript', leakProbes_1.leakProbeServiceWorker);
        if (url.pathname === '/leaks-worker.js')
            return send('text/javascript', leakProbes_1.leakProbeWorker);
        if (url.pathname.startsWith('/page')) {
            return send('text/html', `<html><body><h1>${url.pathname}</h1></body></html>`);
        }
        res.writeHead(404);
        res.end();
    }, true);
});
afterAll(hero_testing_1.Helpers.afterAll);
afterEach(hero_testing_1.Helpers.afterEach);
describe('allowExternalDriver', () => {
    it('gives a localhost endpoint, and only to a session that allows it', async () => {
        const hero = new hero_testing_1.Hero({ allowExternalDriver: true });
        hero_testing_1.Helpers.needsClosing.push(hero);
        const endpoint = new URL(await hero.getCdpEndpoint());
        expect(endpoint.protocol).toBe('ws:');
        expect(endpoint.hostname).toBe('127.0.0.1');
        expect(endpoint.pathname).toMatch(/^\/devtools\/browser\/[\w-]+$/);
        // and nothing answers on the machine's other addresses
        const otherAddresses = Object.values(Os.networkInterfaces())
            .flat()
            .filter((x) => x && x.family === 'IPv4' && !x.internal)
            .map((x) => x.address);
        for (const address of otherAddresses) {
            const reached = await new Promise(resolve => {
                const request = http.get({
                    host: address,
                    port: endpoint.port,
                    path: '/json/version',
                    timeout: 2e3,
                });
                request.once('response', () => resolve(true));
                request.once('error', () => resolve(false));
                request.once('timeout', () => {
                    request.destroy();
                    resolve(false);
                });
            });
            expect(reached).toBe(false);
        }
        const plainHero = new hero_testing_1.Hero();
        hero_testing_1.Helpers.needsClosing.push(plainHero);
        await expect(plainHero.getCdpEndpoint()).rejects.toThrow('allowExternalDriver');
    });
    it('never shares its browser with another session', async () => {
        const external = new hero_testing_1.Hero({ allowExternalDriver: true });
        const plain = new hero_testing_1.Hero();
        hero_testing_1.Helpers.needsClosing.push(external, plain);
        const externalSession = hero_core_1.Session.get(await external.sessionId);
        const plainSession = hero_core_1.Session.get(await plain.sessionId);
        await external.getCdpEndpoint();
        await plain.goto(`${httpsServer.baseUrl}/page-plain`);
        expect(externalSession.browserContext.browser.id).not.toBe(plainSession.browserContext.browser.id);
        expect(plainSession.browserContext.browser.remoteDebuggingUrl).toBeUndefined();
    });
    it("opens Patchright's pages with the session's identity and network", async () => {
        const hero = new hero_testing_1.Hero({
            allowExternalDriver: true,
            userAgent: '~ windows = 11',
            timezoneId: 'Asia/Tokyo',
        });
        hero_testing_1.Helpers.needsClosing.push(hero);
        await hero.goto(`${httpsServer.baseUrl}/page-hero`);
        const heroIdentity = (await hero.getJsValue(`(${readIdentity.toString()})()`, {
            world: 'main',
        }));
        expect(heroIdentity.platform).toBe('Win32');
        expect(heroIdentity.timezone).toBe('Asia/Tokyo');
        const browser = await connect(hero);
        // the session's context is Chrome's default context, the only one a CDP client finds
        const context = browser.contexts()[0];
        expect(context.pages().some(x => x.url().endsWith('/page-hero'))).toBe(true);
        const page = await context.newPage();
        await page.goto(`${httpsServer.baseUrl}/page-patchright`);
        expect(await page.textContent('h1')).toBe('/page-patchright');
        // Patchright evaluates in an isolated world by default; identity values live in the main world
        const identity = await page.evaluate(readIdentity, undefined, {
            isolatedContext: false,
        });
        expect(identity).toEqual(heroIdentity);
        expect(identity.webdriver).toBe(false);
        const request = requests.find(x => x.path === '/page-patchright');
        expect(request.userAgent).toBe(heroIdentity.userAgent);
        expect(request.platformHint).toBe('"Windows"');
        // the request went through the session's MITM proxy, so it has Hero's TLS and HTTP/2 fingerprint
        const session = hero_core_1.Session.get(await hero.sessionId);
        session.db.flush();
        const allUrls = session.db.resources.all().map(x => x.requestUrl);
        expect(allUrls.some(x => x.endsWith('/page-patchright'))).toBe(true);
        // Hero sees the page as a new tab and can keep working next to Patchright
        const tabs = await hero.tabs;
        expect(tabs.length).toBe(2);
        await hero.goto(`${httpsServer.baseUrl}/page-hero-2`);
        expect(await page.evaluate(() => location.pathname)).toBe('/page-patchright');
    });
    it("gives pages in a context Patchright creates the session's identity too", async () => {
        const hero = new hero_testing_1.Hero({ allowExternalDriver: true, userAgent: '~ windows = 11' });
        hero_testing_1.Helpers.needsClosing.push(hero);
        const browser = await connect(hero);
        const otherContext = await browser.newContext();
        const page = await otherContext.newPage();
        await page.goto(`${httpsServer.baseUrl}/page-other-context`, { timeout: 10e3 });
        expect(await page.textContent('h1')).toBe('/page-other-context');
        // Hero prepares every page of its browser; the context only keeps its own cookies and storage
        const identity = await page.evaluate(readIdentity, undefined, {
            isolatedContext: false,
        });
        expect(identity.platform).toBe('Win32');
    });
    it('lets a tab opened outside the session run instead of pausing it', async () => {
        // a normal session in its own Chrome context, on a browser with a debugging port: a tab another client
        // opens in Chrome's default context used to stay paused, waiting for a debugger
        const hero = new hero_testing_1.Hero({ useRemoteDebuggingPort: true });
        hero_testing_1.Helpers.needsClosing.push(hero);
        await hero.goto(`${httpsServer.baseUrl}/page-incognito`);
        const session = hero_core_1.Session.get(await hero.sessionId);
        const endpoint = (await session.browserContext.browser.remoteDebuggingUrl);
        const browser = await patchright_1.chromium.connectOverCDP(endpoint);
        hero_testing_1.Helpers.onClose(() => browser.close().catch(() => null));
        const page = await browser.contexts()[0].newPage();
        await page.goto('data:text/html,<h1>runs</h1>', { timeout: 10e3 });
        expect(await page.textContent('h1')).toBe('runs');
        expect((await hero.tabs).length).toBe(1);
        // it is not the session's page, so Hero's proxy doesn't carry its requests
        await expect(page.goto(`${httpsServer.baseUrl}/page-default-context`, { timeout: 10e3 })).rejects.toThrow('ERR_INVALID_AUTH_CREDENTIALS');
    });
});
describeLeaksOnLinux('allowExternalDriver driven by Patchright', () => {
    let afterLoad;
    let afterEvaluation;
    beforeAll(async () => {
        const hero = new hero_testing_1.Hero({ allowExternalDriver: true, userAgent: '~ windows = 11' });
        hero_testing_1.Helpers.needsClosing.push(hero);
        const browser = await connect(hero);
        const page = await browser.contexts()[0].newPage();
        await page.goto(`${httpsServer.baseUrl}/leaks`);
        for (let i = 0; i < 30; i += 1) {
            const state = await readProbes(page);
            if (state.serviceWorkerControlled && state.childReported)
                break;
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        await new Promise(resolve => setTimeout(resolve, 1e3));
        afterLoad = await readProbes(page);
        await page.evaluate(() => document.title, undefined, { isolatedContext: false });
        await page.evaluate(() => document.title);
        await new Promise(resolve => setTimeout(resolve, 600));
        afterEvaluation = await readProbes(page);
    }, 60e3);
    it('makes Chrome format no logged error (Runtime stays off)', () => {
        expect(afterLoad.stackFormats).toBe(0);
        expect(afterLoad.childReported).toBe(true);
        expect(afterLoad.childStackFormats).toBe(0);
        expect(afterEvaluation.stackFormats).toBe(0);
    });
    it('calls nothing of the page and reads no getters', () => {
        expect(afterEvaluation.foreignConsoleCalls).toBe(0);
        expect(afterEvaluation.foreignStringifyCalls).toBe(0);
        expect(afterEvaluation.getterReads).toBe(0);
    });
    it('shows no automation globals and no hero.localhost requests', () => {
        expect(afterEvaluation.webdriver).toBe(false);
        expect(afterEvaluation.suspiciousGlobals).toEqual([]);
        expect(afterEvaluation.heroLocalhostResourceUrls).toEqual([]);
        expect(afterEvaluation.composedPath.length).toBe(afterEvaluation.composedPath.expectedLength);
    });
});
//# sourceMappingURL=externalDriver.test.js.map
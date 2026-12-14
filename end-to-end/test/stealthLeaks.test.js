"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * What can a page observe of the driver? Each probe in leakProbes.ts is page code that sets a trap, lets the page
 * run, and counts what happened (issue #37). This test drives one full Hero session (client, Core and the browser
 * emulator, because some traces come from Core's injected scripts) through the steps a script typically takes, and
 * reads the probes' state through Hero's isolated world after each step.
 *
 * Known gaps are marked test.failing and name the issue that fixes them (#36 tracks them all). Such a test passes
 * while its body fails. When a fix makes the body pass, the test fails until the marker is removed.
 *
 * Part of the Stealth Score tests (stealth-score/README.md); this one runs in the Test Matrix.
 *
 * Linux only: one session, about 15 seconds.
 */
const Fs = require("fs");
const Os = require("os");
const Path = require("path");
const hero_testing_1 = require("@ulixee/hero-testing");
const hero_core_1 = require("@stag-org/hero-core");
const default_browser_emulator_1 = require("@stag-org/default-browser-emulator");
const leakProbes_1 = require("@stag-org/default-browser-emulator/test/assets/leakProbes");
const describeOnLinux = process.platform === 'linux' ? describe : describe.skip;
// the emulator data for the profile the session claims
const operatingSystemId = 'windows-11';
const userAgent = '~ windows = 11';
let snapshots;
let lazyFrameRequested = false;
let mixedContentChecked = false;
let devtoolsCommands = [];
// a non-loopback address of this machine: http://localhost is a secure origin, so only another host makes an http
// script on an https page mixed content
function nonLoopbackAddress() {
    for (const addresses of Object.values(Os.networkInterfaces())) {
        const address = addresses?.find(x => x.family === 'IPv4' && !x.internal);
        if (address)
            return address.address;
    }
    return undefined;
}
async function readState(hero) {
    // through the isolated world: a main-world evaluation would disturb the probes it reads
    const text = await hero.document.querySelector('#out').textContent;
    return JSON.parse(text);
}
async function settle(ms = 600) {
    await new Promise(resolve => setTimeout(resolve, ms));
}
describeOnLinux('Stealth Score: automation leaks a page can observe', () => {
    beforeAll(async () => {
        const httpServer = await hero_testing_1.Helpers.runKoaServer();
        const address = nonLoopbackAddress();
        httpServer.get('/mixed-content.js', ctx => {
            ctx.type = 'text/javascript';
            ctx.body = leakProbes_1.mixedContentScript;
        });
        const mixedContentScriptUrl = address
            ? `http://${address}:${httpServer.server.address()['port']}/mixed-content.js`
            : undefined;
        mixedContentChecked = !!mixedContentScriptUrl;
        const httpsServer = await hero_testing_1.Helpers.runHttpsServer((req, res) => {
            const url = new URL(req.url, 'https://localhost');
            const send = (type, body) => {
                res.writeHead(200, { 'content-type': type });
                res.end(body);
            };
            if (url.pathname === '/leaks')
                return send('text/html', (0, leakProbes_1.leakProbePage)({ mixedContentScriptUrl }));
            if (url.pathname === '/leaks-frame') {
                return send('text/html', (0, leakProbes_1.leakProbeFrame)(url.searchParams.get('role')));
            }
            if (url.pathname === '/leaks-sw.js')
                return send('text/javascript', leakProbes_1.leakProbeServiceWorker);
            if (url.pathname === '/leaks-worker.js')
                return send('text/javascript', leakProbes_1.leakProbeWorker);
            if (url.pathname === '/leaks-lazy-frame') {
                lazyFrameRequested = true;
                return send('text/html', '<p>lazy</p>');
            }
            res.writeHead(404);
            res.end();
        });
        const hero = new hero_testing_1.Hero({ userAgent });
        hero_testing_1.Helpers.needsClosing.push(hero);
        const sessionId = await hero.sessionId;
        await hero.goto(`${httpsServer.baseUrl}/leaks`);
        await hero.waitForLoad('AllContentLoaded');
        // the service worker takes over the page
        for (let i = 0; i < 30; i += 1) {
            const state = await readState(hero);
            if (state.serviceWorkerControlled && state.composedPath)
                break;
            await settle(100);
        }
        await settle();
        const afterLoad = await readState(hero);
        // a main-world evaluation, as a script that reads page variables makes
        await hero.getJsValue('document.title');
        await settle();
        const afterMainFrameEvaluation = await readState(hero);
        // the same in a child frame: Hero has to look up the frame's context
        const childFrame = await hero.activeTab.getFrameEnvironment(hero.document.querySelector('#child'));
        await childFrame.getJsValue('location.href');
        await settle();
        const afterChildFrameEvaluation = await readState(hero);
        // and in a popup the page opens
        await hero.click(hero.document.querySelector('#open-popup'));
        const popup = await hero.waitForNewTab();
        await popup.waitForLoad('DomContentLoaded');
        await popup.getJsValue('location.href');
        await settle();
        const afterPopupEvaluation = await readState(hero);
        snapshots = {
            afterLoad,
            afterMainFrameEvaluation,
            afterChildFrameEvaluation,
            afterPopupEvaluation,
        };
        const session = hero_core_1.Session.get(sessionId);
        session.db.flush();
        devtoolsCommands = session.db.devtoolsMessages
            .all()
            .filter(x => x.send && x.method)
            .map(x => ({
            method: x.method,
            isBrowserSession: !!x.isBrowserSession,
            workerNumber: x.workerNumber,
        }));
        await hero.close();
    }, 60e3);
    afterAll(hero_testing_1.Helpers.afterAll);
    describe('Runtime and console', () => {
        test('the page loads without Chrome formatting a logged error', () => {
            expect(snapshots.afterLoad.stackFormats).toBe(0);
        });
        test('a main-world evaluation does not make Chrome format a logged error', () => {
            expect(snapshots.afterMainFrameEvaluation.stackFormats).toBe(0);
        });
        test.failing('#38: an evaluation in a child frame does not make Chrome format a logged error', () => {
            expect(snapshots.afterChildFrameEvaluation.childReported).toBe(true);
            expect(snapshots.afterChildFrameEvaluation.childStackFormats).toBe(0);
        });
        test('an evaluation in a popup does not make Chrome format a logged error', () => {
            expect(snapshots.afterPopupEvaluation.popupReported).toBe(true);
            expect(snapshots.afterPopupEvaluation.popupStackFormats).toBe(0);
        });
        test('a getter on a logged object is never read', () => {
            expect(snapshots.afterPopupEvaluation.getterReads).toBe(0);
        });
        test.failing('#41: nothing but the page calls console.debug or console.log', () => {
            expect(snapshots.afterPopupEvaluation.foreignConsoleCalls).toBe(0);
        });
        test('no hero.localhost request reaches a service worker', () => {
            const state = snapshots.afterPopupEvaluation;
            expect(state.serviceWorkerControlled).toBe(true);
            expect(state.heroLocalhostServiceWorkerFetches).toBe(0);
        });
        test.failing('#41: no hero.localhost request shows in resource timing', () => {
            expect(snapshots.afterPopupEvaluation.heroLocalhostResourceUrls).toEqual([]);
        });
        test.failing('#41: nothing but the page calls JSON.stringify', () => {
            expect(snapshots.afterLoad.foreignStringifyCalls).toBe(0);
        });
        // #42 makes the isolated world the default for callers' scripts; a main-world evaluation must stay invisible
        test('a main-world evaluation does not call the page’s JSON.stringify', () => {
            expect(snapshots.afterMainFrameEvaluation.foreignStringifyCalls).toBe(snapshots.afterLoad.foreignStringifyCalls);
        });
    });
    describe('DOM and globals', () => {
        test.failing('#40: a closed shadow root keeps its nodes out of composedPath()', () => {
            const { composedPath } = snapshots.afterLoad;
            expect(composedPath.startsAtHost).toBe(true);
            expect(composedPath.length).toBe(composedPath.expectedLength);
        });
        test('navigator.webdriver is false and no automation globals exist', () => {
            const state = snapshots.afterPopupEvaluation;
            expect(state.webdriver).toBe(false);
            expect(state.suspiciousGlobals).toEqual([]);
            // a real Chrome document has one own property
            expect(state.documentOwnProperties).toEqual(['location']);
        });
        test('window.chrome has the keys of the emulated Chrome', () => {
            const dataPath = Path.join(__dirname, '../../browser-emulator-builder/data', `as-${default_browser_emulator_1.defaultBrowserEngine.id}`, `as-${operatingSystemId}`, 'window-chrome.json');
            const expectedKeys = Object.keys(JSON.parse(Fs.readFileSync(dataPath, 'utf8')).chrome)
                .filter(key => !key.startsWith('_$'))
                .sort();
            expect(snapshots.afterLoad.windowChromeKeys).toEqual(expectedKeys);
        });
        // #43 renames the injected scripts; today their frames are already cut from these stacks
        test('errors thrown by replaced native functions show no injected script names', () => {
            const stacks = snapshots.afterLoad.errorStacks;
            expect(stacks.length).toBeGreaterThan(0);
            expect(stacks.filter(stack => stack.includes('<anonymous-'))).toEqual([]);
        });
    });
    describe('Launch flags (#39)', () => {
        test.failing('#39: an http script on an https page is blocked', () => {
            expect(mixedContentChecked).toBe(true);
            expect(snapshots.afterLoad.mixedContentScriptRan).toBe(false);
        });
        test('a lazy iframe far below the fold does not load', () => {
            expect(lazyFrameRequested).toBe(false);
        });
        test('no media device has a fake device label', () => {
            expect(snapshots.afterLoad.mediaDeviceLabels.filter(label => /fake/i.test(label))).toEqual([]);
        });
    });
    describe('DevTools commands', () => {
        const pageCommands = (method) => devtoolsCommands.filter(x => x.method === method && !x.isBrowserSession && !x.workerNumber)
            .length;
        const workerCommands = (method) => devtoolsCommands.filter(x => x.method === method && x.workerNumber).length;
        test.failing('#38: Runtime.enable is never sent to a page', () => {
            expect(pageCommands('Runtime.enable')).toBe(0);
        });
        test.failing('#41: Console.enable is never sent to a page', () => {
            expect(pageCommands('Console.enable')).toBe(0);
        });
        test.failing('#44: Debugger.enable is never sent to a worker', () => {
            expect(workerCommands('Debugger.enable')).toBe(0);
        });
    });
});
//# sourceMappingURL=stealthLeaks.test.js.map
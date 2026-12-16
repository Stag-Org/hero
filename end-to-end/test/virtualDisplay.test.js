"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const child_process_1 = require("child_process");
const Fs = require("fs");
const Path = require("path");
const hero_core_1 = require("@stag-org/hero-core");
const hero_1 = require("@stag-org/hero");
const TransportBridge_1 = require("@stag-org/net/lib/TransportBridge");
const VirtualDisplay_1 = require("@stag-org/unblocked-agent/lib/VirtualDisplay");
const hero_testing_1 = require("@stag-org/hero-testing");
// A full session in displayMode "virtual": headed Chrome on an Xvfb display Hero starts (Linux only)
const hasXvfb = process.platform === 'linux' &&
    (process.env.PATH ?? '')
        .split(Path.delimiter)
        .some(x => x && Fs.existsSync(Path.join(x, 'Xvfb')));
const describeWithXvfb = hasXvfb ? describe : describe.skip;
let koaServer;
let core;
beforeAll(async () => {
    core = new hero_core_1.default();
    hero_testing_1.Helpers.onClose(core.close, true);
    koaServer = await hero_testing_1.Helpers.runKoaServer();
    koaServer.get('/virtual', ctx => {
        ctx.body = `<html><body style="background:#2a6">
<h1>Virtual display</h1>
<canvas width="50" height="50"></canvas>
<script>
  document.querySelector('canvas').getContext('2d').fillRect(0, 0, 50, 50);
  setTimeout(() => {
    const p = document.createElement('p');
    p.id = 'later';
    p.textContent = 'added after load';
    document.body.append(p);
  }, 50);
</script>
</body></html>`;
    });
});
afterAll(hero_testing_1.Helpers.afterAll);
afterEach(hero_testing_1.Helpers.afterEach);
describeWithXvfb('displayMode virtual', () => {
    it('runs a session, takes screenshots, records the page and leaves no Xvfb behind', async () => {
        const bridge = new TransportBridge_1.default();
        core.addConnection(bridge.transportToClient);
        const connectionToCore = new hero_1.ConnectionToHeroCore(bridge.transportToCore);
        const hero = new hero_1.default({ connectionToCore, displayMode: 'virtual' });
        hero_testing_1.Helpers.needsClosing.push(hero);
        const sessionId = await hero.sessionId;
        await hero.goto(`${koaServer.baseUrl}/virtual`);
        await hero.waitForElement(hero.document.querySelector('#later'));
        const xvfbPid = VirtualDisplay_1.default.current?.pid;
        expect(xvfbPids()).toContain(xvfbPid);
        const readings = await hero.getJsValue(`({
        webdriver: navigator.webdriver,
        outer: window.outerWidth,
        webgl: !!document.createElement('canvas').getContext('webgl'),
      })`);
        expect(readings.webdriver).toBe(false);
        expect(readings.outer).toBeGreaterThan(0);
        expect(readings.webgl).toBe(true);
        const screenshot = await hero.activeTab.takeScreenshot({ format: 'png' });
        // a blank 1x1 or all-white frame is a few hundred bytes; this page has colour and text
        expect(screenshot.length).toBeGreaterThan(2000);
        // the DOM recording (what replay plays back) has the element the page added after load
        const session = hero_core_1.Session.get(sessionId);
        const browser = session.browserContext.browser;
        expect(browser.engine.isVirtualDisplay).toBe(true);
        await session.getTab(await hero.activeTab.tabId).flushDomChanges();
        session.db.flush();
        const recording = session.db.domChanges.all();
        expect(recording.some(x => x.attributes?.id === 'later' || x.textContent === 'added after load')).toBe(true);
        await hero.close();
        await core.close();
        expect(VirtualDisplay_1.default.current).toBeUndefined();
        expect(xvfbPids()).not.toContain(xvfbPid);
    });
});
function xvfbPids() {
    try {
        return (0, child_process_1.execFileSync)('pgrep', ['-x', 'Xvfb'], { encoding: 'utf8' })
            .split('\n')
            .filter(Boolean)
            .map(Number);
    }
    catch {
        return [];
    }
}
//# sourceMappingURL=virtualDisplay.test.js.map
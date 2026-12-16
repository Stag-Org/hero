"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const hero_core_1 = require("@stag-org/hero-core");
const hero_1 = require("@stag-org/hero");
const TransportBridge_1 = require("@stag-org/net/lib/TransportBridge");
const hero_testing_1 = require("@stag-org/hero-testing");
// A full session in native mode (#45): the option reaches the emulator through Core, and no emulator script is sent
let koaServer;
let core;
beforeAll(async () => {
    core = new hero_core_1.default();
    hero_testing_1.Helpers.onClose(core.close, true);
    koaServer = await hero_testing_1.Helpers.runKoaServer();
    koaServer.get('/native', ctx => {
        ctx.body = `<html><body><h1>Native</h1></body></html>`;
    });
});
afterAll(hero_testing_1.Helpers.afterAll);
afterEach(hero_testing_1.Helpers.afterEach);
async function openSession(options = {}) {
    const bridge = new TransportBridge_1.default();
    core.addConnection(bridge.transportToClient);
    const connectionToCore = new hero_1.ConnectionToHeroCore(bridge.transportToCore);
    const hero = new hero_1.default({ connectionToCore, ...options });
    hero_testing_1.Helpers.needsClosing.push(hero);
    const sessionId = await hero.sessionId;
    await hero.goto(`${koaServer.baseUrl}/native`);
    return { hero, sessionId };
}
function emulatorScriptsSent(sessionId) {
    const session = hero_core_1.Session.get(sessionId);
    session.db.flush();
    return session.db.devtoolsMessages.all().filter(x => x.send &&
        x.method === 'Page.addScriptToEvaluateOnNewDocument' &&
        // the wrapper of the emulator's script (lib/DomOverridesBuilder.ts); the log keeps only its start
        String(x.params).includes('newDocumentScriptWrapper')).length;
}
describe('emulation: native', () => {
    it('sends no emulator script and reports the machine Hero runs on', async () => {
        const { hero, sessionId } = await openSession({ emulation: 'native' });
        const readings = await hero.getJsValue(`({ userAgent: navigator.userAgent, platform: navigator.userAgentData.platform })`);
        expect(readings.userAgent).not.toContain('Headless');
        const hostPlatform = { win32: 'Windows', darwin: 'macOS' }[process.platform] ?? 'Linux';
        expect(readings.platform).toBe(hostPlatform);
        expect(emulatorScriptsSent(sessionId)).toBe(0);
        expect((await hero.meta).userAgentString).toBe(readings.userAgent);
        await hero.close();
    });
    it('emulates by default', async () => {
        const { hero, sessionId } = await openSession();
        expect(emulatorScriptsSent(sessionId)).toBeGreaterThan(0);
        await hero.close();
    });
});
//# sourceMappingURL=nativeMode.test.js.map
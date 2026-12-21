import HeroCore, { Session } from '@stag-org/hero-core';
import Hero, { ConnectionToHeroCore } from '@stag-org/hero';
import TransportBridge from '@stag-org/net/lib/TransportBridge';
import { Helpers } from '@stag-org/hero-testing';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';

// A full session in native mode (#45): the option reaches the emulator through Core, and no emulator script is sent
let koaServer: ITestKoaServer;
let core: HeroCore;
beforeAll(async () => {
  core = new HeroCore();
  Helpers.onClose(core.close, true);
  koaServer = await Helpers.runKoaServer();
  koaServer.get('/native', ctx => {
    ctx.body = `<html><body><h1>Native</h1></body></html>`;
  });
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

async function openSession(
  options: { emulation?: 'native' | 'device' } = {},
): Promise<{ hero: Hero; sessionId: string }> {
  const bridge = new TransportBridge();
  core.addConnection(bridge.transportToClient);
  const connectionToCore = new ConnectionToHeroCore(bridge.transportToCore);
  const hero = new Hero({ connectionToCore, ...options });
  Helpers.needsClosing.push(hero);
  const sessionId = await hero.sessionId;
  await hero.goto(`${koaServer.baseUrl}/native`);
  return { hero, sessionId };
}

function emulatorScriptsSent(sessionId: string): number {
  const session = Session.get(sessionId);
  session!.db.flush();
  return session!.db.devtoolsMessages.all().filter(
    x =>
      x.send &&
      x.method === 'Page.addScriptToEvaluateOnNewDocument' &&
      // the wrapper of the emulator's script (lib/DomOverridesBuilder.ts); the log keeps only its start
      String(x.params).includes('newDocumentScriptWrapper'),
  ).length;
}

describe('emulation: native', () => {
  it('sends no emulator script and reports the machine Hero runs on', async () => {
    const { hero, sessionId } = await openSession({ emulation: 'native' });
    const readings = await hero.getJsValue<{ userAgent: string; platform: string }>(
      `({ userAgent: navigator.userAgent, platform: navigator.userAgentData.platform })`,
    );
    expect(readings.userAgent).not.toContain('Headless');
    const hostPlatform =
      ({ win32: 'Windows', darwin: 'macOS' } as Record<string, string>)[process.platform] ??
      'Linux';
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

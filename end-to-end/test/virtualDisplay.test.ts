import { execFileSync } from 'child_process';
import * as Fs from 'fs';
import * as Path from 'path';
import HeroCore, { Session } from '@stag-org/hero-core';
import Hero, { ConnectionToHeroCore } from '@stag-org/hero';
import TransportBridge from '@stag-org/net/lib/TransportBridge';
import VirtualDisplay from '@stag-org/unblocked-agent/lib/VirtualDisplay';
import { Helpers } from '@stag-org/hero-testing';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';

// A full session in displayMode "virtual": headed Chrome on an Xvfb display Hero starts (Linux only)
const hasXvfb =
  process.platform === 'linux' &&
  (process.env.PATH ?? '')
    .split(Path.delimiter)
    .some(x => x && Fs.existsSync(Path.join(x, 'Xvfb')));
const describeWithXvfb = hasXvfb ? describe : describe.skip;

let koaServer: ITestKoaServer;
let core: HeroCore;
beforeAll(async () => {
  core = new HeroCore();
  Helpers.onClose(core.close, true);
  koaServer = await Helpers.runKoaServer();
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
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

describeWithXvfb('displayMode virtual', () => {
  it('runs a session, takes screenshots, records the page and leaves no Xvfb behind', async () => {
    const bridge = new TransportBridge();
    core.addConnection(bridge.transportToClient);
    const connectionToCore = new ConnectionToHeroCore(bridge.transportToCore);
    const hero = new Hero({ connectionToCore, displayMode: 'virtual' });
    Helpers.needsClosing.push(hero);
    const sessionId = await hero.sessionId;

    await hero.goto(`${koaServer.baseUrl}/virtual`);
    await hero.waitForElement(hero.document.querySelector('#later'));
    const xvfbPid = VirtualDisplay.current?.pid;
    expect(xvfbPids()).toContain(xvfbPid);

    const readings = await hero.getJsValue<{ webdriver: boolean; outer: number; webgl: boolean }>(
      `({
        webdriver: navigator.webdriver,
        outer: window.outerWidth,
        webgl: !!document.createElement('canvas').getContext('webgl'),
      })`,
    );
    expect(readings.webdriver).toBe(false);
    expect(readings.outer).toBeGreaterThan(0);
    expect(readings.webgl).toBe(true);

    const screenshot = await hero.activeTab.takeScreenshot({ format: 'png' });
    // a blank 1x1 or all-white frame is a few hundred bytes; this page has colour and text
    expect(screenshot.length).toBeGreaterThan(2000);

    // the DOM recording (what replay plays back) has the element the page added after load
    const session = Session.get(sessionId);
    const browser = session!.browserContext!.browser;
    expect(browser.engine.isVirtualDisplay).toBe(true);
    await session!.getTab(await hero.activeTab.tabId)!.flushDomChanges();
    session!.db.flush();
    const recording = session!.db.domChanges.all();
    expect(
      recording.some(x => x.attributes?.id === 'later' || x.textContent === 'added after load'),
    ).toBe(true);

    await hero.close();
    await core.close();
    expect(VirtualDisplay.current).toBeUndefined();
    expect(xvfbPids()).not.toContain(xvfbPid);
  });
});

function xvfbPids(): number[] {
  try {
    return execFileSync('pgrep', ['-x', 'Xvfb'], { encoding: 'utf8' })
      .split('\n')
      .filter(Boolean)
      .map(Number);
  } catch {
    return [];
  }
}

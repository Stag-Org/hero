/**
 * What can a page observe of the driver? Each probe in leakProbes.ts is page code that sets a trap, lets the page
 * run, and counts what happened (issue #37). This test drives one full Hero session (client, Core and the browser
 * emulator, because some traces come from Core's injected scripts) through the steps a script typically takes, and
 * reads the probes' state through Hero's isolated world after each step.
 *
 * Known gaps are marked test.fails and name the issue that fixes them (#36 tracks them all). Such a test passes
 * while its body fails. When a fix makes the body pass, the test fails until the marker is removed.
 *
 * Part of the Stealth Score tests (stealth-score/README.md). Opt-in: set HERO_STEALTH_SCORE=1. The "Stealth Score"
 * workflow runs it, when started by hand.
 *
 * Linux only: one session, about 15 seconds.
 */
import * as Fs from 'fs';
import * as Path from 'path';
import { Helpers, Hero } from '@stag-org/hero-testing';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';
import { Session } from '@stag-org/hero-core';
import { Dns, IDnsEntry } from '@stag-org/unblocked-agent-mitm/lib/Dns';
import { createPromise } from '@stag-org/commons/lib/utils';
import { defaultBrowserEngine } from '@stag-org/default-browser-emulator';
import { emulatorScriptNamePattern } from '@stag-org/default-browser-emulator/lib/DomOverridesBuilder';
import {
  ILeakProbeState,
  leakProbeFrame,
  leakProbePage,
  leakProbeServiceWorker,
  leakProbeWorker,
  mixedContentScript,
} from '@stag-org/default-browser-emulator/test/assets/leakProbes';

// Opt-in (HERO_STEALTH_SCORE=1), like the rest of the Stealth Score: the workflow runs it when started by hand.
const describeOnLinux =
  process.env.HERO_STEALTH_SCORE === '1' && process.platform === 'linux' ? describe : describe.skip;

// the emulator data for the profile the session claims
const operatingSystemId = 'windows-11';
// pinned to the default Chrome (ULX_DEFAULT_BROWSER_ID): a selector without a version picks any installed one, and
// the Chrome gate installs a second (#244)
const chromeMajor = Number(defaultBrowserEngine!.version.major);
const userAgent = `~ chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1} & windows = 11`;

interface ISnapshots {
  afterLoad: ILeakProbeState;
  afterDefaultEvaluation: ILeakProbeState;
  afterMainFrameEvaluation: ILeakProbeState;
  afterChildFrameEvaluation: ILeakProbeState;
  afterPopupEvaluation: ILeakProbeState;
}

let snapshots: ISnapshots;
let lazyFrameRequested = false;
let devtoolsCommands: {
  method?: string;
  isBrowserSession: boolean;
  workerNumber?: number;
  params?: string;
}[] = [];
let browserMajorVersion: number;
let grantedMediaDevices: { permission: string; labels: string[] };

// http://localhost is a secure origin, and Chrome lets a secure page load scripts from private IP literals (Local
// Network Access), so the mixed-content script comes from a made-up public host name that Hero's proxy resolves to
// this machine
const mixedContentHost = 'mixed-content.example';

function resolveInHeroDns(host: string, ip: string): void {
  const entry = createPromise<IDnsEntry>();
  entry.resolve({ aRecords: [{ ip, expiry: new Date(Date.now() + 3600e3) }] });
  Dns.dnsEntries.set(host, entry);
}

async function readState(hero: Hero): Promise<ILeakProbeState> {
  // through the isolated world: a main-world evaluation would disturb the probes it reads
  // the page saves its state every 100 ms, so it can be empty right after a fast load
  let text = '';
  for (let i = 0; i < 50 && !text; i += 1) {
    text = (await hero.document.querySelector('#out').textContent) ?? '';
    if (!text) await settle(100);
  }
  return JSON.parse(text);
}

async function settle(ms = 600): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, ms));
}

describeOnLinux('Stealth Score: automation leaks a page can observe', () => {
  beforeAll(async () => {
    const httpServer: ITestKoaServer = await Helpers.runKoaServer();
    resolveInHeroDns(mixedContentHost, '127.0.0.1');
    httpServer.get('/mixed-content.js', ctx => {
      ctx.type = 'text/javascript';
      ctx.body = mixedContentScript;
    });
    const mixedContentScriptUrl = `http://${mixedContentHost}:${(httpServer.server.address() as { port: number }).port}/mixed-content.js`;

    const httpsServer = await Helpers.runHttpsServer((req, res) => {
      const url = new URL(req.url ?? '/', 'https://localhost');
      const send = (type: string, body: string): void => {
        res.writeHead(200, { 'content-type': type });
        res.end(body);
      };
      if (url.pathname === '/leaks')
        return send('text/html', leakProbePage({ mixedContentScriptUrl }));
      if (url.pathname === '/leaks-frame') {
        return send('text/html', leakProbeFrame(url.searchParams.get('role') as 'child' | 'popup'));
      }
      if (url.pathname === '/leaks-sw.js') return send('text/javascript', leakProbeServiceWorker);
      if (url.pathname === '/leaks-worker.js') return send('text/javascript', leakProbeWorker);
      if (url.pathname === '/leaks-lazy-frame') {
        lazyFrameRequested = true;
        return send('text/html', '<p>lazy</p>');
      }
      res.writeHead(404);
      res.end();
    });

    const hero = new Hero({ userAgent });
    Helpers.needsClosing.push(hero);
    const sessionId = await hero.sessionId;

    await hero.goto(`${httpsServer.baseUrl}/leaks`);
    await hero.waitForLoad('AllContentLoaded');
    // the service worker takes over the page
    for (let i = 0; i < 30; i += 1) {
      const state = await readState(hero);
      if (state.serviceWorkerControlled && state.composedPath) break;
      await settle(100);
    }
    await settle();
    const afterLoad = await readState(hero);

    // a default evaluation runs in the isolated world (#42), even one that calls a built-in the page replaced
    await hero.getJsValue('JSON.stringify([document.title])');
    await settle();
    const afterDefaultEvaluation = await readState(hero);

    // a main-world evaluation, as a script that reads page variables makes
    await hero.getJsValue('document.title', { world: 'main' });
    await settle();
    const afterMainFrameEvaluation = await readState(hero);

    // the same in a child frame: Hero has to look up the frame's context
    const childFrame = await hero.activeTab.getFrameEnvironment(
      hero.document.querySelector('#child'),
    );
    await childFrame!.getJsValue('location.href', { world: 'main' });
    await settle();
    const afterChildFrameEvaluation = await readState(hero);

    // and in a popup the page opens
    await hero.click(hero.document.querySelector('#open-popup'));
    const popup = await hero.waitForNewTab();
    await popup.waitForLoad('DomContentLoaded');
    await popup.getJsValue('location.href', { world: 'main' });
    await settle();
    const afterPopupEvaluation = await readState(hero);

    snapshots = {
      afterLoad,
      afterDefaultEvaluation,
      afterMainFrameEvaluation,
      afterChildFrameEvaluation,
      afterPopupEvaluation,
    };

    const session = Session.get(sessionId);
    browserMajorVersion = session!.browserContext!.browser.majorVersion;
    session!.db.flush();
    devtoolsCommands = session!.db.devtoolsMessages
      .all()
      .filter(x => x.send && x.method)
      .map(x => ({
        method: x.method,
        isBrowserSession: !!x.isBrowserSession,
        workerNumber: x.workerNumber,
        params: x.params,
      }));

    // Chrome shows a page the labels of its media devices only with permission. Last, so no probe above sees it
    await session!.browserContext!.browser.devtoolsSession.send('Browser.grantPermissions', {
      browserContextId: session!.browserContext!.id,
      permissions: ['audioCapture', 'videoCapture'],
    });
    grantedMediaDevices = await hero.getJsValue(`(async () => ({
      permission: (await navigator.permissions.query({ name: 'camera' })).state,
      labels: (await navigator.mediaDevices.enumerateDevices()).map(device => device.label),
    }))()`);
    await hero.close();
  }, 60e3);

  afterAll(Helpers.afterAll);

  describe('Runtime and console', () => {
    test('the page loads without Chrome formatting a logged error', () => {
      expect(snapshots.afterLoad.stackFormats).toBe(0);
    });

    test('a main-world evaluation does not make Chrome format a logged error', () => {
      expect(snapshots.afterMainFrameEvaluation.stackFormats).toBe(0);
    });

    test('an evaluation in a child frame does not make Chrome format a logged error', () => {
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

    test('nothing but the page calls console.debug or console.log', () => {
      expect(snapshots.afterPopupEvaluation.foreignConsoleCalls).toBe(0);
    });

    test('no hero.localhost request reaches a service worker', () => {
      const state = snapshots.afterPopupEvaluation;
      expect(state.serviceWorkerControlled).toBe(true);
      expect(state.heroLocalhostServiceWorkerFetches).toBe(0);
    });

    test('no hero.localhost request shows in resource timing', () => {
      expect(snapshots.afterPopupEvaluation.heroLocalhostResourceUrls).toEqual([]);
    });

    test('nothing but the page calls JSON.stringify', () => {
      expect(snapshots.afterLoad.foreignStringifyCalls).toBe(0);
    });

    test('a default evaluation does not call the page’s JSON.stringify, even when its code calls it (#42)', () => {
      expect(snapshots.afterDefaultEvaluation.foreignStringifyCalls).toBe(
        snapshots.afterLoad.foreignStringifyCalls,
      );
    });

    test('a main-world evaluation does not call the page’s JSON.stringify', () => {
      expect(snapshots.afterMainFrameEvaluation.foreignStringifyCalls).toBe(
        snapshots.afterLoad.foreignStringifyCalls,
      );
    });
  });

  describe('DOM and globals', () => {
    test('a closed shadow root keeps its nodes out of composedPath()', () => {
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
      const dataPath = Path.join(
        __dirname,
        '../../emulator-data',
        `as-${defaultBrowserEngine!.id}`,
        `as-${operatingSystemId}`,
        'window-chrome.json',
      );
      const expectedKeys = Object.keys(JSON.parse(Fs.readFileSync(dataPath, 'utf8')).chrome)
        .filter(key => !key.startsWith('_$'))
        .sort();
      expect(snapshots.afterLoad.windowChromeKeys).toEqual(expectedKeys);
    });

    test('errors thrown by replaced native functions show no injected script names', () => {
      const stacks = snapshots.afterLoad.errorStacks;
      expect(stacks.length).toBeGreaterThan(0);
      expect(stacks.filter(stack => emulatorScriptNamePattern.test(stack))).toEqual([]);
    });
  });

  describe('Launch flags (#39)', () => {
    test('an http script on an https page is blocked', () => {
      expect(snapshots.afterLoad.mixedContentScriptRan).toBe(false);
    });

    test('a lazy iframe far below the fold does not load', () => {
      expect(lazyFrameRequested).toBe(false);
    });

    test('scrollbars take space on a page with a Windows profile', () => {
      // a page taller than the window (the lazy iframe sits far below the fold)
      expect(snapshots.afterLoad.scrollbarWidth).toBeGreaterThan(0);
    });

    test("mouse events report the emulated window's place on the screen (#107)", () => {
      // Hero moved the mouse to click #open-popup. Windows: a side frame, also at the bottom; macOS: none
      const read = snapshots.afterPopupEvaluation.mouseOffsets;
      expect(read).toBeTruthy();
      const sideFrame = Math.floor((read!.outerWidth - read!.innerWidth) / 2);
      expect(read!.eventX).toBe(read!.screenX + sideFrame);
      expect(read!.eventY).toBe(read!.screenY + read!.outerHeight - read!.innerHeight - sideFrame);
    });

    test('a page without media permission sees its media devices without labels', () => {
      const labels = snapshots.afterLoad.mediaDeviceLabels;
      expect(labels.length).toBeGreaterThan(0);
      expect(labels.filter(Boolean)).toEqual([]);
    });

    test('a page with media permission can read the labels of its media devices', () => {
      expect(grantedMediaDevices.permission).toBe('granted');
      expect(grantedMediaDevices.labels.length).toBeGreaterThan(0);
    });

    // known gap: --use-fake-device-for-media-stream stays, because a server has no media devices without it (#39)
    test.fails('no media device has a fake device label', () => {
      expect(grantedMediaDevices.labels.filter(label => /fake/i.test(label))).toEqual([]);
    });
  });

  describe('DevTools commands', () => {
    const pageCommands = (method: string): number =>
      devtoolsCommands.filter(x => x.method === method && !x.isBrowserSession && !x.workerNumber)
        .length;
    const workerCommands = (method: string): number =>
      devtoolsCommands.filter(x => x.method === method && x.workerNumber).length;

    test('Runtime.enable is never sent to a page', () => {
      expect(pageCommands('Runtime.enable')).toBe(0);
    });

    test('Console.enable is never sent to a page', () => {
      expect(pageCommands('Console.enable')).toBe(0);
    });

    test('the page made dedicated, shared and service workers', () => {
      const workerNumbers = new Set(devtoolsCommands.map(x => x.workerNumber).filter(Boolean));
      expect(workerNumbers.size).toBeGreaterThanOrEqual(3);
    });

    // Hero holds a dedicated or shared worker once, at the instrumentation breakpoint before its script, so the worker
    // polyfill runs after Chrome has added the worker's late globals (#305). The Debugger domain is off again before
    // the worker's code runs (Worker.test checks that a `debugger` statement doesn't stop), so a page can measure the
    // pause only (about 3.5 ms a worker, #339). Any other Debugger command, or the domain left on, is a leak.
    test('a worker gets only the pause before its script, and the Debugger domain is off afterwards', () => {
      const byWorker = new Map<number, typeof devtoolsCommands>();
      for (const command of devtoolsCommands) {
        if (!command.workerNumber || !command.method!.startsWith('Debugger.')) continue;
        if (!byWorker.has(command.workerNumber)) byWorker.set(command.workerNumber, []);
        byWorker.get(command.workerNumber)!.push(command);
      }
      const allowed = [
        'Debugger.enable',
        'Debugger.setInstrumentationBreakpoint',
        'Debugger.resume',
        'Debugger.removeBreakpoint',
        'Debugger.disable',
      ];
      // older Chrome can start a shared worker's script early, so the agent also holds shared workers with a line-0
      // breakpoint there (Worker.needsLineZeroBreakpoint)
      if (browserMajorVersion < 158) allowed.push('Debugger.setBreakpointByUrl');
      for (const [workerNumber, commands] of byWorker) {
        const methods = commands.map(x => x.method);
        expect({ workerNumber, others: methods.filter(x => !allowed.includes(x!)) }).toEqual({
          workerNumber,
          others: [],
        });
        for (const command of commands) {
          if (command.method === 'Debugger.setInstrumentationBreakpoint') {
            expect(JSON.parse(command.params!)).toEqual({
              instrumentation: 'beforeScriptExecution',
            });
          }
          if (command.method === 'Debugger.setBreakpointByUrl') {
            expect(command.params).toContain('?shared');
          }
        }
        expect({ workerNumber, last: methods.at(-1) }).toEqual({
          workerNumber,
          last: 'Debugger.disable',
        });
      }
    });

    test('a service worker gets no Debugger command', () => {
      // Hero doesn't hold a service worker (Worker.evaluateBeforeScriptExpressionsNow), so at least one of the
      // page's workers never saw the Debugger domain
      const workerNumbers = new Set(devtoolsCommands.map(x => x.workerNumber).filter(Boolean));
      const withDebugger = new Set(
        devtoolsCommands
          .filter(x => x.workerNumber && x.method!.startsWith('Debugger.'))
          .map(x => x.workerNumber),
      );
      expect(workerNumbers.size - withDebugger.size).toBeGreaterThanOrEqual(1);
    });
  });
});

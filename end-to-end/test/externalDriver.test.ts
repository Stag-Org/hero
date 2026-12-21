/**
 * A session created with `allowExternalDriver` hands its browser to another CDP client (#55). Patchright, the
 * Playwright build that leaves the Runtime domain off, attaches to `hero.getCdpEndpoint()` and opens its own page in
 * the browser's default context, where the session runs. That page must carry the session's identity, and its
 * requests must go through Hero's network layer (Hero's TLS and HTTP/2 fingerprint).
 *
 * The leak-probe checks are part of the Stealth Score tests, so they only run with HERO_STEALTH_SCORE=1 on Linux,
 * like stealthLeaks.test.ts.
 */
import { Helpers, Hero } from '@stag-org/hero-testing';
import { ITestHttpServer } from '@stag-org/hero-testing/helpers';
import HeroCore, { Session } from '@stag-org/hero-core';
import {
  ILeakProbeState,
  leakProbeFrame,
  leakProbePage,
  leakProbeServiceWorker,
  leakProbeWorker,
} from '@stag-org/default-browser-emulator/test/assets/leakProbes';
import { defaultBrowserEngine } from '@stag-org/default-browser-emulator';
import { chromium } from 'patchright';
import type { Browser as PwBrowser, Page as PwPage } from 'patchright';
import * as http from 'http';
import * as Os from 'os';

const describeLeaksOnLinux =
  process.env.HERO_STEALTH_SCORE === '1' && process.platform === 'linux' ? describe : describe.skip;

// pinned to the default Chrome (ULX_DEFAULT_BROWSER_ID): a selector without a version picks any installed one, and
// the Chrome gate installs a second (#244)
const chromeMajor = Number(defaultBrowserEngine!.version.major);
const windows11 = `~ chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1} & windows = 11`;

let httpsServer: ITestHttpServer<any>;
const requests: { path: string; userAgent: string; platformHint: string }[] = [];

// identity values, read in the page's main world (Hero's overrides exist only there)
function readIdentity(): {
  userAgent: string;
  platform: string;
  uaPlatform: string;
  timezone: string;
  hardwareConcurrency: number;
  screenWidth: number;
  webdriver: boolean;
} {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    uaPlatform: (navigator as any).userAgentData?.platform,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    hardwareConcurrency: navigator.hardwareConcurrency,
    screenWidth: screen.width,
    webdriver: navigator.webdriver,
  };
}

async function connect(hero: Hero): Promise<PwBrowser> {
  const endpoint = await hero.getCdpEndpoint();
  const browser = await chromium.connectOverCDP(endpoint);
  Helpers.onClose(() => browser.close().catch(() => null));
  return browser;
}

async function readProbes(page: PwPage): Promise<ILeakProbeState> {
  // locator reads run in Patchright's utility world, so they don't disturb the probes
  let text = '';
  for (let i = 0; i < 50 && !text; i += 1) {
    text = (await page.locator('#out').textContent()) ?? '';
    if (!text) await new Promise(resolve => setTimeout(resolve, 100));
  }
  return JSON.parse(text);
}

beforeAll(async () => {
  // allowExternalDriver is a launch option
  HeroCore.allowClientLaunchOptions = true;
  Helpers.onClose(() => {
    HeroCore.allowClientLaunchOptions = false;
  }, true);
  httpsServer = await Helpers.runHttpsServer((req, res) => {
    const url = new URL(req.url ?? '/', 'https://localhost');
    requests.push({
      path: url.pathname,
      userAgent: req.headers['user-agent'] ?? '',
      platformHint: req.headers['sec-ch-ua-platform'] as string,
    });
    const send = (type: string, body: string): void => {
      res.writeHead(200, { 'content-type': type });
      res.end(body);
    };
    if (url.pathname === '/leaks') return send('text/html', leakProbePage({}));
    if (url.pathname === '/leaks-frame') {
      return send('text/html', leakProbeFrame(url.searchParams.get('role') as 'child' | 'popup'));
    }
    if (url.pathname === '/leaks-sw.js') return send('text/javascript', leakProbeServiceWorker);
    if (url.pathname === '/leaks-worker.js') return send('text/javascript', leakProbeWorker);
    if (url.pathname.startsWith('/page')) {
      return send('text/html', `<html><body><h1>${url.pathname}</h1></body></html>`);
    }
    res.writeHead(404);
    res.end();
  }, true);
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

describe('allowExternalDriver', () => {
  it('gives a localhost endpoint, and only to a session that allows it', async () => {
    const hero = new Hero({ allowExternalDriver: true });
    Helpers.needsClosing.push(hero);
    const endpoint = new URL(await hero.getCdpEndpoint());
    expect(endpoint.protocol).toBe('ws:');
    expect(endpoint.hostname).toBe('127.0.0.1');
    expect(endpoint.pathname).toMatch(/^\/devtools\/browser\/[\w-]+$/);

    // and nothing answers on the machine's other addresses
    const otherAddresses = Object.values(Os.networkInterfaces())
      .flat()
      .filter((x: any) => x && x.family === 'IPv4' && !x.internal)
      .map((x: any) => x.address as string);
    for (const address of otherAddresses) {
      const reached = await new Promise<boolean>(resolve => {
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

    const plainHero = new Hero();
    Helpers.needsClosing.push(plainHero);
    await expect(plainHero.getCdpEndpoint()).rejects.toThrow('allowExternalDriver');
  });

  it('never shares its browser with another session', async () => {
    const external = new Hero({ allowExternalDriver: true });
    const plain = new Hero();
    Helpers.needsClosing.push(external, plain);
    const externalSession = Session.get(await external.sessionId);
    const plainSession = Session.get(await plain.sessionId);
    await external.getCdpEndpoint();
    await plain.goto(`${httpsServer.baseUrl}/page-plain`);
    expect(externalSession!.browserContext!.browser.id).not.toBe(
      plainSession!.browserContext!.browser.id,
    );
    expect(plainSession!.browserContext!.browser.remoteDebuggingUrl).toBeUndefined();
  });

  it("opens Patchright's pages with the session's identity and network", async () => {
    const hero = new Hero({
      allowExternalDriver: true,
      userAgent: windows11,
      timezoneId: 'Asia/Tokyo',
    });
    Helpers.needsClosing.push(hero);
    await hero.goto(`${httpsServer.baseUrl}/page-hero`);
    const heroIdentity = (await hero.getJsValue(`(${readIdentity.toString()})()`, {
      world: 'main',
    })) as ReturnType<typeof readIdentity>;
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
    } as any);
    expect(identity).toEqual(heroIdentity);
    expect(identity.webdriver).toBe(false);

    const request = requests.find(x => x.path === '/page-patchright');
    expect(request!.userAgent).toBe(heroIdentity.userAgent);
    expect(request!.platformHint).toBe('"Windows"');

    // the request went through the session's MITM proxy, so it has Hero's TLS and HTTP/2 fingerprint
    const session = Session.get(await hero.sessionId);
    session!.db.flush();
    const allUrls = session!.db.resources.all().map(x => x.requestUrl);
    expect(allUrls.some(x => x.endsWith('/page-patchright'))).toBe(true);

    // Hero sees the page as a new tab and can keep working next to Patchright
    const tabs = await hero.tabs;
    expect(tabs.length).toBe(2);
    await hero.goto(`${httpsServer.baseUrl}/page-hero-2`);
    expect(await page.evaluate(() => location.pathname)).toBe('/page-patchright');
  });

  it("gives pages in a context Patchright creates the session's identity too", async () => {
    const hero = new Hero({ allowExternalDriver: true, userAgent: windows11 });
    Helpers.needsClosing.push(hero);
    const browser = await connect(hero);
    const otherContext = await browser.newContext();
    const page = await otherContext.newPage();
    await page.goto(`${httpsServer.baseUrl}/page-other-context`, { timeout: 10e3 });
    expect(await page.textContent('h1')).toBe('/page-other-context');
    // Hero prepares every page of its browser; the context only keeps its own cookies and storage
    const identity = await page.evaluate(readIdentity, undefined, {
      isolatedContext: false,
    } as any);
    expect(identity.platform).toBe('Win32');
  });

  it('lets a tab opened outside the session run instead of pausing it', async () => {
    // a normal session in its own Chrome context, on a browser with a debugging port: a tab another client
    // opens in Chrome's default context used to stay paused, waiting for a debugger
    const hero = new Hero({ useRemoteDebuggingPort: true });
    Helpers.needsClosing.push(hero);
    await hero.goto(`${httpsServer.baseUrl}/page-incognito`);
    const session = Session.get(await hero.sessionId);
    const endpoint = (await session!.browserContext!.browser.remoteDebuggingUrl)!;
    const browser = await chromium.connectOverCDP(endpoint);
    Helpers.onClose(() => browser.close().catch(() => null));
    const page = await browser.contexts()[0].newPage();
    await page.goto('data:text/html,<h1>runs</h1>', { timeout: 10e3 });
    expect(await page.textContent('h1')).toBe('runs');
    expect((await hero.tabs).length).toBe(1);
    // it is not the session's page, so Hero's proxy doesn't carry its requests
    await expect(
      page.goto(`${httpsServer.baseUrl}/page-default-context`, { timeout: 10e3 }),
    ).rejects.toThrow('ERR_INVALID_AUTH_CREDENTIALS');
  });
});

describeLeaksOnLinux('allowExternalDriver driven by Patchright', () => {
  let afterLoad: ILeakProbeState;
  let afterEvaluation: ILeakProbeState;

  beforeAll(async () => {
    const hero = new Hero({ allowExternalDriver: true, userAgent: windows11 });
    Helpers.needsClosing.push(hero);
    const browser = await connect(hero);
    const page = await browser.contexts()[0].newPage();
    await page.goto(`${httpsServer.baseUrl}/leaks`);
    for (let i = 0; i < 30; i += 1) {
      const state = await readProbes(page);
      if (state.serviceWorkerControlled && state.childReported) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    await new Promise(resolve => setTimeout(resolve, 1e3));
    afterLoad = await readProbes(page);
    await page.evaluate(() => document.title, undefined, { isolatedContext: false } as any);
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

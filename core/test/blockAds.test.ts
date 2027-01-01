import * as Fs from 'fs';
import * as Path from 'path';
import { AddressInfo } from 'net';
import AdBlocker from '@stag-org/ad-blocker-plugin/lib/AdBlockerCorePlugin';
import Core from '../index';
import { Helpers, Hero } from '@stag-org/hero-testing';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';
import { createPromise } from '@stag-org/commons/lib/utils';
import { Dns, IDnsEntry } from '@stag-org/unblocked-agent-mitm/lib/Dns';
import {
  getAdBlockerDir,
  loadEngine,
  refreshIfStale,
  updateLists,
} from '@stag-org/ad-blocker-plugin/lib/FilterLists';

let koaServer: ITestKoaServer;
let port: number;
let dataDir: string;
const listUrl = () => `${koaServer.baseUrl}/filters.txt`;

const filterList = `! test list
||ads.test^$third-party
||tracker.test^
@@||tracker.test^*/allowed.js
/banner/*$image
`;

const requestsByPath = new Map<string, number>();

function resolveInHeroDns(host: string): void {
  const entry = createPromise<IDnsEntry>();
  entry.resolve({ aRecords: [{ ip: '127.0.0.1', expiry: new Date(Date.now() + 3600e3) }] });
  Dns.dnsEntries.set(host, entry);
}

function count(path: string): number {
  return requestsByPath.get(path) ?? 0;
}

const pageHtml = (adsHost: string) => `<html><body>
<div id="out"></div>
<script>
  window.results = {};
  function done(name, value) {
    window.results[name] = value;
    document.querySelector('#out').textContent = JSON.stringify(window.results);
  }
</script>
<script src="http://${adsHost}/ad.js" onload="done('script', 'load')" onerror="done('script', 'error')"></script>
<img src="http://cdn.test:PORT/banner/1.png" onload="done('img', 'load')" onerror="done('img', 'error')">
<script>
  fetch('http://tracker.test:PORT/collect').then(
    r => done('fetch', 'resolved ' + r.status),
    e => done('fetch', 'rejected ' + e.name),
  );
  fetch('http://tracker.test:PORT/allowed.js').then(
    r => done('allowedFetch', 'resolved ' + r.status),
    e => done('allowedFetch', 'rejected ' + e.name),
  );
</script>
</body></html>`;

beforeAll(async () => {
  koaServer = await Helpers.runKoaServer();
  port = (koaServer.server.address() as AddressInfo).port;
  for (const host of ['site.test', 'ads.test', 'cdn.test', 'tracker.test']) resolveInHeroDns(host);
  koaServer.use(async (ctx, next) => {
    requestsByPath.set(ctx.path, count(ctx.path) + 1);
    await next();
  });
  koaServer.get('/filters.txt', ctx => {
    ctx.body = filterList;
  });
  koaServer.get('/page', ctx => {
    ctx.body = pageHtml(`ads.test:${port}`).replace(/PORT/g, String(port));
  });
  koaServer.get('/ad.js', ctx => {
    ctx.type = 'text/javascript';
    ctx.body = 'window.adLoaded = true;';
  });
  koaServer.get('/banner/1.png', ctx => {
    ctx.type = 'image/png';
    ctx.body = Helpers.getLogo();
  });
  koaServer.get('/collect', ctx => {
    ctx.set('Access-Control-Allow-Origin', '*');
    ctx.body = 'ok';
  });
  koaServer.get('/allowed.js', ctx => {
    ctx.set('Access-Control-Allow-Origin', '*');
    ctx.body = 'ok';
  });
  koaServer.get('/tracker-home', ctx => {
    ctx.body = '<html><body><h1>Tracker home</h1></body></html>';
  });

  dataDir = Path.resolve(Core.dataDir!);
  Fs.rmSync(getAdBlockerDir(dataDir), { recursive: true, force: true });
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

async function readResults(hero: Hero, expectedKeys: number): Promise<Record<string, string>> {
  for (let i = 0; i < 100; i += 1) {
    const text = await hero.document.querySelector('#out').textContent;
    const results = text ? JSON.parse(text) : {};
    if (Object.keys(results).length >= expectedKeys) return results;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('The page did not finish loading its resources');
}

test('loads no engine and blocks nothing when blockAds is off', async () => {
  const hero = new Hero();
  Helpers.needsClosing.push(hero);
  const before = count('/ad.js');
  await hero.goto(`http://site.test:${port}/page`);
  const results = await readResults(hero, 4);
  expect(results).toEqual({
    script: 'load',
    img: 'load',
    fetch: 'resolved 200',
    allowedFetch: 'resolved 200',
  });
  expect(await hero.getJsValue('window.adLoaded', { world: 'main' })).toBe(true);
  expect(count('/ad.js')).toBe(before + 1);
  const isEngineLoaded = Object.keys(require.cache).some(x => x.includes('@ghostery/adblocker'));
  expect(isEngineLoaded).toBe(false);
});

test('fails session creation with the download command when the lists are missing', async () => {
  const hero = new Hero({ blockAds: true });
  Helpers.needsClosing.push(hero);
  await expect(hero.sessionId).rejects.toThrow('pnpm exec hero-ad-blocker update');
});

test('downloads lists only with the update command', async () => {
  const result = await updateLists(dataDir, [listUrl()]);
  expect(result.networkFilters).toBeGreaterThanOrEqual(4);
  expect(Fs.existsSync(result.engineFile)).toBe(true);
  const listsDir = Path.join(getAdBlockerDir(dataDir), 'lists');
  expect(Fs.readdirSync(listsDir)).toHaveLength(1);
});

test('blocks listed third-party requests the way a content blocker does', async () => {
  await updateLists(dataDir, [listUrl()]);
  const hero = new Hero({ blockAds: { lists: [listUrl()] } });
  Helpers.needsClosing.push(hero);
  const adRequests = count('/ad.js');
  const collectRequests = count('/collect');
  const bannerRequests = count('/banner/1.png');
  const listRequests = count('/filters.txt');

  await hero.goto(`http://site.test:${port}/page`);
  const results = await readResults(hero, 4);
  expect(results).toEqual({
    script: 'error',
    img: 'error',
    fetch: 'rejected TypeError',
    allowedFetch: 'resolved 200',
  });
  expect(await hero.getJsValue('window.adLoaded', { world: 'main' })).toBeUndefined();

  // never sent upstream
  expect(count('/ad.js')).toBe(adRequests);
  expect(count('/collect')).toBe(collectRequests);
  expect(count('/banner/1.png')).toBe(bannerRequests);
  // and a session never downloads lists
  expect(count('/filters.txt')).toBe(listRequests);

  const script = await hero.findResource({ url: /ad\.js/ });
  expect(script!.blockedBy).toBe('||ads.test^$third-party');
  const banner = await hero.findResource({ url: /banner/ });
  expect(banner!.blockedBy).toBe('/banner/*$image');
  const collect = await hero.findResource({ url: /collect/ });
  expect(collect!.blockedBy).toBe('||tracker.test^');
});

test('does not block a first-party request, the page itself, or allowed urls', async () => {
  await updateLists(dataDir, [listUrl()]);
  const hero = new Hero({ blockAds: { lists: [listUrl()], allow: ['cdn.test:*/banner/'] } });
  Helpers.needsClosing.push(hero);

  // the ads host is the first party here, so its $third-party rule does not apply
  const adRequests = count('/ad.js');
  await hero.goto(`http://ads.test:${port}/page`);
  const results = await readResults(hero, 4);
  expect(results.script).toBe('load');
  expect(results.img).toBe('load');
  expect(results.fetch).toBe('rejected TypeError');
  expect(count('/ad.js')).toBe(adRequests + 1);

  // a main-frame document is never blocked, even on a listed host
  await hero.goto(`http://tracker.test:${port}/tracker-home`);
  expect(await hero.document.querySelector('h1').textContent).toBe('Tracker home');
});

test('resets a blocked HTTP/2 stream without failing the rest of the connection', async () => {
  let adRequests = 0;
  const server = await Helpers.runHttp2Server((req, res) => {
    if (req.url === '/ad.js') adRequests += 1;
    if (req.url === '/page') {
      res.setHeader('content-type', 'text/html');
      res.end(
        pageHtml(`ads.test:${server.port}`)
          .replace(/http:/g, 'https:')
          .replace(/PORT/g, String(server.port)),
      );
      return;
    }
    res.setHeader('access-control-allow-origin', '*');
    res.end('ok');
  });
  await updateLists(dataDir, [listUrl()]);
  const hero = new Hero({ blockAds: { lists: [listUrl()] } });
  Helpers.needsClosing.push(hero);
  await hero.goto(`https://site.test:${server.port}/page`);
  const results = await readResults(hero, 4);
  expect(results).toEqual({
    script: 'error',
    img: 'error',
    fetch: 'rejected TypeError',
    allowedFetch: 'resolved 200',
  });
  expect(adRequests).toBe(0);
  const script = await hero.findResource({ url: /ad\.js/ });
  expect(script!.blockedBy).toBe('||ads.test^$third-party');
  expect(await hero.document.querySelector('#out').textContent).toBeTruthy();
});

test('recompiles overlapping filter list sets when one input changes', async () => {
  const lists = ['https://a.test/rules', 'https://b.test/rules'];
  let text = '||example.test^';
  const fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => new Response(text));
  const dir = Fs.mkdtempSync(Path.join(dataDir, 'overlap-'));
  try {
    await updateLists(dir, lists);
    const before = loadEngine(dir, lists);
    text = '||changed.test^\n||additional.test^';
    await updateLists(dir, [lists[0]]);
    const after = loadEngine(dir, lists);
    expect(after.getFilters().networkFilters.length).toBeGreaterThan(
      before.getFilters().networkFilters.length,
    );
  } finally {
    fetchMock.mockRestore();
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('match WebSockets, beacons and third-party stylesheet subresources', async () => {
  const dir = Fs.mkdtempSync(Path.join(dataDir, 'types-'));
  const lists = ['https://example.test/rules'];
  const download = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(
      async () =>
        new Response(
          [
            '||socket.test^$websocket',
            '||stats.test^$ping',
            '||css.test^$third-party,domain=page.test',
          ].join('\n'),
        ),
    );
  try {
    await updateLists(dir, lists);
    const plugin = new AdBlocker({
      emulationProfile: {},
      dataDir: dir,
      customConfig: { lists },
    } as any);
    const match = (url: string, type: string, dest: string) =>
      plugin.shouldInterceptRequest(new URL(url), type as any, {
        documentUrl: 'https://page.test/',
        headers: {
          'sec-fetch-dest': dest,
          'sec-fetch-site': 'cross-site',
          referer: 'https://css.test/style.css',
        },
      });
    expect(match('wss://socket.test/data', 'Websocket', 'empty')).toBeTruthy();
    expect(match('https://stats.test/send', 'Ping', 'empty')).toBeTruthy();
    expect(match('https://stats.test/send', 'XHR', 'empty')).toBe(false);
    expect(match('https://css.test/a.png', 'Image', 'image')).toBeTruthy();
  } finally {
    download.mockRestore();
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('concurrent list updates retain independent timestamps and retry only stale lists', async () => {
  const dir = Fs.mkdtempSync(Path.join(dataDir, 'partial-'));
  const a = 'https://a.test/rules',
    b = 'https://b.test/rules',
    bad = 'https://missing.test/rules';
  const download = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async url =>
      String(url) === bad ? new Response('', { status: 503 }) : new Response('||ads.test^'),
    );
  try {
    await Promise.all([updateLists(dir, [a]), updateLists(dir, [b])]);
    await expect(updateLists(dir, [a, bad])).rejects.toThrow(/503/);
    download.mockClear();
    const error = await new Promise<Error>(resolve =>
      refreshIfStale(dir, [a, b, bad], 24, resolve),
    );
    expect(error.message).toContain('503');
    expect(download.mock.calls.map(x => x[0])).toEqual([bad]);
    expect(loadEngine(dir, [a, b])).toBeTruthy();
  } finally {
    download.mockRestore();
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});

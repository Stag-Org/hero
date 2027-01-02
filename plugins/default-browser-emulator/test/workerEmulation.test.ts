import Pool from '@stag-org/unblocked-agent/lib/Pool';
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import { ITestKoaServer } from '@stag-org/unblocked-agent-testing/helpers';
import BrowserEmulator, { defaultBrowserEngine } from '../index';

/**
 * Workers must see the emulated navigator from their first line (#44). Each worker reads its navigator before
 * anything else and reports it; a worker whose script ran before the emulator's overrides would report the host's
 * values. The agent holds new workers with waitForDebuggerOnStart only, without the Debugger domain.
 */

let pool: Pool;
let koaServer: ITestKoaServer;
const logger = TestLogger.forTest(module);
// enough rounds to catch an override that sometimes lands late
const rounds = 5;

const readNavigator = `({
  hardwareConcurrency: navigator.hardwareConcurrency,
  deviceMemory: navigator.deviceMemory,
  userAgent: navigator.userAgent,
  platform: navigator.platform,
  rtt: navigator.connection?.rtt,
})`;

beforeAll(async () => {
  pool = new Pool({ plugins: [BrowserEmulator] });
  Helpers.onClose(() => pool.close(), true);
  await pool.start();
  koaServer = await Helpers.runKoaServer();

  const script = (
    ctx: { set(name: string, value: string): void; body: unknown },
    body: string,
  ): void => {
    ctx.set('content-type', 'application/javascript');
    ctx.body = `const firstLine = ${readNavigator};\n${body}`;
  };
  koaServer.get('/first-line/dedicated.js', ctx => script(ctx, 'postMessage(firstLine);'));
  koaServer.get('/first-line/shared.js', ctx =>
    script(ctx, 'onconnect = event => event.ports[0].postMessage(firstLine);'),
  );
  koaServer.get('/first-line/service.js', ctx =>
    script(
      ctx,
      `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('message', event => event.source.postMessage(firstLine));`,
    ),
  );
  koaServer.get('/first-line/page', ctx => {
    const round = Number(ctx.query.round);
    ctx.body = `<html><body><script>
  window.results = { page: ${readNavigator} };
  new Worker('/first-line/dedicated.js?round=${round}').onmessage = event => {
    results.dedicated = event.data;
  };
  const shared = new SharedWorker('/first-line/shared.js?round=${round}');
  shared.port.onmessage = event => {
    results.shared = event.data;
  };
  navigator.serviceWorker.addEventListener('message', event => {
    results.service = event.data;
  });
  navigator.serviceWorker
    .register('/first-line/service.js?round=${round}', { scope: '/first-line/scope-${round}/' })
    .then(registration => {
      const worker = registration.installing || registration.waiting || registration.active;
      worker.postMessage('report');
    })
    .catch(error => {
      results.service = { error: String(error) };
    });
</script></body></html>`;
  });
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

test('dedicated, shared and service workers see the emulated navigator from their first line', async () => {
  const agent = pool.createAgent({
    logger,
    customEmulatorConfig: { userAgentSelector: '~ windows = 11' },
  });
  Helpers.needsClosing.push(agent);
  const page = await agent.newPage();
  // shared workers on Chrome before 158 are held differently (Worker.needsLineZeroBreakpoint) and checked more loosely
  const strictSharedWorkers = agent.browserContext!.browser.majorVersion >= 158;
  let sharedWorkerMisses = 0;

  for (let round = 0; round < rounds; round += 1) {
    await page.goto(`${koaServer.baseUrl}/first-line/page?round=${round}`);
    let results: Record<string, any> | undefined;
    for (let i = 0; i < 100; i += 1) {
      results = await page.evaluate<Record<string, any>>('window.results');
      if (results?.dedicated && results.shared && results.service) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!results) throw new Error(`Round ${round}: the page collected no results.`);
    const { deviceProfile } = agent.emulationProfile;
    expect(results.page.hardwareConcurrency).toBe(deviceProfile!.hardwareConcurrency);
    expect(results.page.rtt).toBe(deviceProfile!.rtt);
    expect({ round, dedicated: results.dedicated }).toEqual({ round, dedicated: results.page });
    if (strictSharedWorkers) {
      expect({ round, shared: results.shared }).toEqual({ round, shared: results.page });
    } else if (JSON.stringify(results.shared) !== JSON.stringify(results.page)) {
      sharedWorkerMisses += 1;
    }
    expect({ round, service: results.service }).toEqual({ round, service: results.page });
  }
  expect(sharedWorkerMisses).toBeLessThanOrEqual(1);
}, 60e3);

// what a macOS Chrome 158 has in every scope and a Linux one lacks (or has), read the same way in the page and workers
const readMacScope = `(async () => {
  const hevc = 'video/mp4; codecs="hvc1.1.6.L120.90"';
  const decoding = await navigator.mediaCapabilities.decodingInfo({
    type: 'file',
    video: { contentType: hevc, width: 1920, height: 1080, bitrate: 5000000, framerate: 30 },
  });
  return {
    barcodeDetector: typeof BarcodeDetector,
    // Hero attaches to a service worker twice, and its second run must leave the first one's Proxy alone
    proxySource: Proxy.toString(),
    notificationImage: 'image' in Notification.prototype,
    hevcFile: decoding.supported && decoding.powerEfficient,
    // WebCodecs is in windows and dedicated workers only. In a dedicated worker Chrome adds it (and the other
    // secure-context interfaces) after Hero's worker scripts ran, so there it keeps the host's answer (#269)
    hevcDecoder:
      typeof document === 'undefined'
        ? 'not checked'
        : (await VideoDecoder.isConfigSupported({ codec: 'hvc1.1.6.L120.90', codedWidth: 1920, codedHeight: 1080 }))
            .supported,
    // window-only questions (#282)
    windowMedia:
      typeof document === 'undefined'
        ? 'not checked'
        : [
            document.createElement('video').canPlayType(hevc),
            MediaRecorder.isTypeSupported('audio/mp4;codecs=mp4a.40.2'),
            RTCRtpSender.getCapabilities('video').codecs.some(x => x.mimeType === 'video/H265'),
          ].join(','),
  };
})()`;

test('every scope gets the emulated macOS objects and media answers (#271, #269, #282)', async () => {
  const chromeMajor = Number(defaultBrowserEngine!.version.major);
  // the emulator data has worker polyfills and media answers from Chrome 158's references on
  if (chromeMajor < 158) return;

  koaServer.get('/mac-scope/dedicated.js', ctx => {
    ctx.set('content-type', 'application/javascript');
    ctx.body = `${readMacScope}.then(postMessage);`;
  });
  koaServer.get('/mac-scope/shared.js', ctx => {
    ctx.set('content-type', 'application/javascript');
    ctx.body = `onconnect = event => ${readMacScope}.then(x => event.ports[0].postMessage(x));`;
  });
  koaServer.get('/mac-scope/service.js', ctx => {
    ctx.set('content-type', 'application/javascript');
    ctx.body = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('message', event => ${readMacScope}.then(x => event.source.postMessage(x)));`;
  });
  koaServer.get('/mac-scope/page', ctx => {
    ctx.body = `<html><body><script>
  window.results = {};
  ${readMacScope}.then(x => (results.page = x));
  new Worker('/mac-scope/dedicated.js').onmessage = event => (results.dedicated = event.data);
  new SharedWorker('/mac-scope/shared.js').port.onmessage = event => (results.shared = event.data);
  navigator.serviceWorker.addEventListener('message', event => (results.service = event.data));
  navigator.serviceWorker
    .register('/mac-scope/service.js', { scope: '/mac-scope/sw/' })
    .then(registration => (registration.installing || registration.waiting || registration.active).postMessage('report'))
    .catch(error => (results.service = { error: String(error) }));
</script></body></html>`;
  });

  const agent = pool.createAgent({
    logger,
    customEmulatorConfig: {
      userAgentSelector: `~ chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1} & mac = 15`,
    },
  });
  Helpers.needsClosing.push(agent);
  const page = await agent.newPage();
  await page.goto(`${koaServer.baseUrl}/mac-scope/page`);
  let results: Record<string, any> = {};
  for (let i = 0; i < 100; i += 1) {
    results = (await page.evaluate<Record<string, any>>('window.results')) ?? {};
    if (results.page && results.dedicated && results.shared && results.service) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  // HEVC is only claimed where the host's Chrome has it: on a Mac, not on a Linux server (O12.32)
  // On Windows it depends on the machine's GPU, so there every scope only has to agree with the page.
  const hasHevc =
    process.platform === 'win32' ? results.page.hevcFile : process.platform === 'darwin';
  const mac = {
    barcodeDetector: 'function',
    proxySource: 'function Proxy() { [native code] }',
    notificationImage: false,
    hevcFile: hasHevc,
  };
  expect(results.page).toEqual({
    ...mac,
    hevcDecoder: hasHevc,
    windowMedia: hasHevc ? 'probably,true,true' : ',true,false',
  });
  const worker = { ...mac, hevcDecoder: 'not checked', windowMedia: 'not checked' };
  expect(results.dedicated).toEqual(worker);
  expect(results.shared).toEqual(worker);
  expect(results.service).toEqual(worker);
}, 60e3);

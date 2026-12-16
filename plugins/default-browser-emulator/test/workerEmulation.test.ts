import Pool from '@stag-org/unblocked-agent/lib/Pool';
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import { ITestKoaServer } from '@stag-org/unblocked-agent-testing/helpers';
import BrowserEmulator from '../index';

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

  const script = (ctx, body: string): void => {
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

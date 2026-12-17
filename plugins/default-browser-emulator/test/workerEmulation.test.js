"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Pool_1 = require("@stag-org/unblocked-agent/lib/Pool");
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const index_1 = require("../index");
/**
 * Workers must see the emulated navigator from their first line (#44). Each worker reads its navigator before
 * anything else and reports it; a worker whose script ran before the emulator's overrides would report the host's
 * values. The agent holds new workers with waitForDebuggerOnStart only, without the Debugger domain.
 */
let pool;
let koaServer;
const logger = unblocked_agent_testing_1.TestLogger.forTest(module);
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
    pool = new Pool_1.default({ plugins: [index_1.default] });
    unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
    await pool.start();
    koaServer = await unblocked_agent_testing_1.Helpers.runKoaServer();
    const script = (ctx, body) => {
        ctx.set('content-type', 'application/javascript');
        ctx.body = `const firstLine = ${readNavigator};\n${body}`;
    };
    koaServer.get('/first-line/dedicated.js', ctx => script(ctx, 'postMessage(firstLine);'));
    koaServer.get('/first-line/shared.js', ctx => script(ctx, 'onconnect = event => event.ports[0].postMessage(firstLine);'));
    koaServer.get('/first-line/service.js', ctx => script(ctx, `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('message', event => event.source.postMessage(firstLine));`));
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
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
afterEach(unblocked_agent_testing_1.Helpers.afterEach);
test('dedicated, shared and service workers see the emulated navigator from their first line', async () => {
    const agent = pool.createAgent({
        logger,
        customEmulatorConfig: { userAgentSelector: '~ windows = 11' },
    });
    unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
    const page = await agent.newPage();
    // shared workers on Chrome before 158 are held differently (Worker.needsLineZeroBreakpoint) and checked more loosely
    const strictSharedWorkers = agent.browserContext.browser.majorVersion >= 158;
    let sharedWorkerMisses = 0;
    for (let round = 0; round < rounds; round += 1) {
        await page.goto(`${koaServer.baseUrl}/first-line/page?round=${round}`);
        let results;
        for (let i = 0; i < 100; i += 1) {
            results = await page.evaluate('window.results');
            if (results?.dedicated && results.shared && results.service)
                break;
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        if (!results)
            throw new Error(`Round ${round}: the page collected no results.`);
        const { deviceProfile } = agent.emulationProfile;
        expect(results.page.hardwareConcurrency).toBe(deviceProfile.hardwareConcurrency);
        expect(results.page.rtt).toBe(deviceProfile.rtt);
        expect({ round, dedicated: results.dedicated }).toEqual({ round, dedicated: results.page });
        if (strictSharedWorkers) {
            expect({ round, shared: results.shared }).toEqual({ round, shared: results.page });
        }
        else if (JSON.stringify(results.shared) !== JSON.stringify(results.page)) {
            sharedWorkerMisses += 1;
        }
        expect({ round, service: results.service }).toEqual({ round, service: results.page });
    }
    expect(sharedWorkerMisses).toBeLessThanOrEqual(1);
}, 60e3);
//# sourceMappingURL=workerEmulation.test.js.map
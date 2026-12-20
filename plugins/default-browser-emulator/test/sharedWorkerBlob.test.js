"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Pool_1 = require("@stag-org/unblocked-agent/lib/Pool");
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const index_1 = require("../index");
/**
 * A SharedWorker built from a blob: URL must behave as in plain Chrome (#182): two constructions with the same
 * URL share one worker, the worker's location is the URL the page passed, module workers load, top-level
 * declarations are globals, and the worker sees the emulated navigator from its first line.
 *
 * Chrome before 158 starts such a worker before the emulator reaches it, so there Hero wraps the script (see
 * needsSharedWorkerBlobWrapper) and the worker's location is the wrapper's. Run those with
 * SHARED_WORKER_TEST_CHROME=135 (or 130) when that Chrome is installed.
 */
let pool;
let koaServer;
const logger = unblocked_agent_testing_1.TestLogger.forTest(module);
const chromeMajor = Number(process.env.SHARED_WORKER_TEST_CHROME ?? index_1.defaultBrowserEngine.version.major);
beforeAll(async () => {
    pool = new Pool_1.default({ plugins: [index_1.default] });
    unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
    await pool.start();
    koaServer = await unblocked_agent_testing_1.Helpers.runKoaServer();
    koaServer.get('/shared-blob', ctx => {
        ctx.body = `<html><body><script>
  const classicSource = \`
    const firstLine = { hardwareConcurrency: navigator.hardwareConcurrency, platform: navigator.platform };
    var topLevelVar = 1;
    let connections = 0;
    onconnect = event => {
      connections += 1;
      event.ports[0].postMessage({
        firstLine,
        later: navigator.platform,
        connections,
        href: location.href,
        topLevelVarIsGlobal: self.topLevelVar === 1,
        globals: Object.getOwnPropertyNames(self).filter(x => x === 'original' || x === 'runWhenReady'),
      });
    };\`;
  const classicUrl = URL.createObjectURL(new Blob([classicSource], { type: 'text/javascript' }));
  const moduleUrl = URL.createObjectURL(
    new Blob(['onconnect = event => event.ports[0].postMessage({ module: typeof import.meta.url })'], {
      type: 'text/javascript',
    }),
  );
  const ask = (url, options) =>
    new Promise(resolve => {
      const worker = new SharedWorker(url, options);
      worker.onerror = () => resolve({ error: true });
      worker.port.onmessage = event => resolve(event.data);
    });
  (async () => {
    const first = await ask(classicUrl);
    const second = await ask(classicUrl);
    const module = await Promise.race([
      ask(moduleUrl, { type: 'module' }),
      new Promise(resolve => setTimeout(() => resolve({ timeout: true }), 5000)),
    ]);
    window.results = {
      classicUrl,
      first,
      second,
      module,
      page: { hardwareConcurrency: navigator.hardwareConcurrency, platform: navigator.platform },
    };
  })();
</script></body></html>`;
    });
});
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
afterEach(unblocked_agent_testing_1.Helpers.afterEach);
test('a blob: SharedWorker is shared, keeps its URL and sees the emulated navigator', async () => {
    const agent = pool.createAgent({
        logger,
        customEmulatorConfig: {
            userAgentSelector: `~ chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1} & windows = 11`,
        },
    });
    unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
    const page = await agent.newPage();
    await page.goto(`${koaServer.baseUrl}/shared-blob`);
    let results;
    for (let i = 0; i < 100 && !results; i += 1) {
        results = await page.evaluate('window.results');
        if (!results)
            await new Promise(resolve => setTimeout(resolve, 100));
    }
    expect(results.page.hardwareConcurrency).toBe(agent.emulationProfile.deviceProfile.hardwareConcurrency);
    expect(agent.browserContext.browser.majorVersion).toBe(chromeMajor);
    expect(results.first.firstLine).toEqual(results.page);
    expect(results.first.later).toBe(results.page.platform);
    if (chromeMajor >= 158) {
        expect(results.first.href).toBe(results.classicUrl);
    }
    else {
        expect(results.first.href).toMatch(/^blob:/);
    }
    expect(results.first.topLevelVarIsGlobal).toBe(true);
    expect(results.first.globals).toEqual([]);
    expect(results.first.connections).toBe(1);
    // the second construction connects to the same worker
    expect(results.second.connections).toBe(2);
    expect(results.module).toEqual({ module: 'string' });
}, 30e3);
//# sourceMappingURL=sharedWorkerBlob.test.js.map
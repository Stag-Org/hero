"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const Pool_1 = require("@stag-org/unblocked-agent/lib/Pool");
const Location_1 = require("@stag-org/unblocked-specification/agent/browser/Location");
const index_1 = require("../index");
const Devices_1 = require("../lib/Devices");
const logger = unblocked_agent_testing_1.TestLogger.forTest(module);
let server;
let pool;
beforeAll(async () => {
    pool = new Pool_1.default({ plugins: [index_1.default] });
    unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
    await pool.start();
    server = await unblocked_agent_testing_1.Helpers.runHttpServer({
        handler(req, res) {
            if (req.url === '/style.css') {
                res.writeHead(200, { 'content-type': 'text/css' });
                return res.end('body { margin: 0 }');
            }
            res.writeHead(200, { 'content-type': 'text/html' });
            res.end('<html><head><link rel="stylesheet" href="/style.css"></head><body>x</body></html>');
        },
    });
});
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
afterEach(unblocked_agent_testing_1.Helpers.afterEach);
test("performance entries and the heap limit on an http page are Chrome's and the device's (#181, #183)", async () => {
    const agent = pool.createAgent({ logger });
    unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
    const page = await agent.newPage();
    await page.goto(server.baseUrl);
    await page.waitForLoad(Location_1.LoadStatus.AllContentLoaded);
    const result = await page.evaluate(`(() => {
  const getter = () => Object.getOwnPropertyDescriptor(PerformanceNavigationTiming.prototype, 'activationStart').get;
  const before = getter();
  const navigation = performance.getEntries().find(x => x.entryType === 'navigation');
  performance.getEntriesByType('navigation');
  let foreign;
  try {
    foreign = 'returned ' + getter().call({});
  } catch (error) {
    foreign = error.constructor.name;
  }
  return {
    sameGetter: before === getter(),
    foreign,
    navigationOwnKeys: Object.getOwnPropertyNames(navigation),
    stylesheet: performance.getEntriesByType('resource').find(x => x.name.endsWith('/style.css'))
      ?.renderBlockingStatus,
    protocol: location.protocol,
    heapLimit: console.memory.jsHeapSizeLimit,
    preciseHeapLimit: performance.memory.jsHeapSizeLimit,
  };
})()`);
    expect(result).toMatchObject({
        sameGetter: true,
        foreign: 'TypeError',
        navigationOwnKeys: [],
        stylesheet: 'blocking',
        protocol: 'http:',
    });
    // console.memory is rounded to Chrome's buckets: the emulated limit, rounded, on http pages too
    const { maxHeapSize } = agent.emulationProfile.deviceProfile;
    expect(result.heapLimit).toBe((0, Devices_1.roundMemorySize)(maxHeapSize));
    // performance.memory is precise in a process locked to one site, else rounded: the emulated limit either way
    expect([maxHeapSize, (0, Devices_1.roundMemorySize)(maxHeapSize)]).toContain(result.preciseHeapLimit);
});
//# sourceMappingURL=performanceAndMemory.test.js.map
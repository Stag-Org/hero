import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import { ITestHttpServer } from '@stag-org/unblocked-agent-testing/helpers';
import Pool from '@stag-org/unblocked-agent/lib/Pool';
import { LoadStatus } from '@stag-org/unblocked-specification/agent/browser/Location';
import * as http from 'http';
import BrowserEmulator from '../index';
import { roundMemorySize } from '../lib/Devices';

const logger = TestLogger.forTest(module);

let server: ITestHttpServer<http.Server>;
let pool: Pool;
beforeAll(async () => {
  pool = new Pool({ plugins: [BrowserEmulator] });
  Helpers.onClose(() => pool.close(), true);
  await pool.start();
  server = await Helpers.runHttpServer({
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
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

test("performance entries and the heap limit on an http page are Chrome's and the device's (#181, #183)", async () => {
  const agent = pool.createAgent({ logger });
  Helpers.needsClosing.push(agent);
  const page = await agent.newPage();
  await page.goto(server.baseUrl);
  await page.waitForLoad(LoadStatus.AllContentLoaded);

  const result = await page.evaluate<any>(`(() => {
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
  const { maxHeapSize } = agent.emulationProfile.deviceProfile!;
  expect(result.heapLimit).toBe(roundMemorySize(maxHeapSize!));
  // performance.memory is precise in a process locked to one site, else rounded: the emulated limit either way
  expect([maxHeapSize, roundMemorySize(maxHeapSize!)]).toContain(result.preciseHeapLimit);
});

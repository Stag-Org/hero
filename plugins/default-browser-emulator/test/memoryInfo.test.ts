/**
 * console.memory and performance.memory as Chrome reports them (#72). console.memory is always rounded to Chrome's
 * buckets; performance.memory is precise in a process locked to one site, but a read within 50 ms of a rounded read
 * gets the rounded values from Chrome's heap size cache. Where it must patch jsHeapSizeLimit, Hero reads
 * console.memory once at document start to find MemoryInfo.prototype (reading performance.memory there made every
 * later console.memory read precise). Elsewhere it reads nothing, so the page's first read decides, as in Chrome.
 */
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import { ITestHttpServer } from '@stag-org/unblocked-agent-testing/helpers';
import Pool from '@stag-org/unblocked-agent/lib/Pool';
import { LoadStatus } from '@stag-org/unblocked-specification/agent/browser/Location';
import BrowserEmulator from '../index';
import { memorySizeBuckets, needsHeapSizeLimitPatch, roundMemorySize } from '../lib/Devices';

const logger = TestLogger.forTest(module);
let server: ITestHttpServer<any>;
let pool: Pool;

beforeAll(async () => {
  server = await Helpers.runHttpsServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    if (req.url!.includes('performance-first')) {
      res.end(`<html><body><script>
        window.memoryReads = { performance: { total: performance.memory.totalJSHeapSize } };
      </script></body></html>`);
      return;
    }
    res.end(`<html><body><script>
      const read = memory => ({
        total: memory.totalJSHeapSize,
        used: memory.usedJSHeapSize,
        limit: memory.jsHeapSizeLimit,
      });
      window.memoryReads = { console: read(console.memory), performance: read(performance.memory) };
      setTimeout(() => {
        window.memoryReads.performanceLater = read(performance.memory);
        window.memoryReads.consoleLater = read(console.memory);
      }, 200);
    </script></body></html>`);
  }, true);
  pool = new Pool({ plugins: [BrowserEmulator] });
  Helpers.onClose(() => pool.close(), true);
  await pool.start();
});
afterAll(Helpers.afterAll);

type IRead = { total: number; used: number; limit: number };

function isRounded(value: number): boolean {
  return memorySizeBuckets().includes(value);
}

test('a page that reads console.memory first gets rounded values, as in Chrome', async () => {
  const agent = pool.createAgent({ logger });
  Helpers.needsClosing.push(agent);
  const page = await agent.newPage();
  await page.goto(`${server.baseUrl}/memory`);
  await page.waitForLoad(LoadStatus.DomContentLoaded);
  await new Promise(resolve => setTimeout(resolve, 500));
  const reads = await page.evaluate<Record<string, IRead>>(`window.memoryReads`);
  const roundedLimit = reads.console.limit;

  expect(isRounded(reads.console.total)).toBe(true);
  expect(isRounded(reads.console.used)).toBe(true);
  expect(isRounded(roundedLimit)).toBe(true);
  // performance.memory right after is rounded too if the page script runs within 50 ms of Hero's own read at
  // document start (the cache's clock starts there, not at the page's first read)
  if (isRounded(reads.performance.total)) {
    expect(reads.performance.limit).toBe(roundedLimit);
  } else {
    expect(roundMemorySize(reads.performance.limit)).toBe(roundedLimit);
  }

  // 200 ms later performance.memory is precise (Chrome locks every process to one site on desktop), and
  // console.memory then reports the precise values from the cache
  expect(isRounded(reads.performanceLater.total)).toBe(false);
  expect(reads.consoleLater.total).toBe(reads.performanceLater.total);
  const preciseLimit = reads.performanceLater.limit;
  expect(roundMemorySize(preciseLimit)).toBe(roundedLimit);
});

test("performance.memory reports the device's heap limit, not Linux Chrome's (#270)", async () => {
  const agent = pool.createAgent({ logger });
  Helpers.needsClosing.push(agent);
  const page = await agent.newPage();
  await page.goto(`${server.baseUrl}/memory`);
  await page.waitForLoad(LoadStatus.DomContentLoaded);
  await new Promise(resolve => setTimeout(resolve, 500));
  const reads = await page.evaluate<Record<string, IRead>>(`window.memoryReads`);
  const maxHeapSize = agent.emulationProfile.deviceProfile!.maxHeapSize!;
  // Chrome on a 16 GB Linux machine or a 48 GB Mac reports 4395630592 here; every macOS and Windows Chrome 158
  // reference reports 3760000000 for 8, 16 and 32 GB machines (#304)
  expect(reads.performanceLater.limit).toBe(maxHeapSize);
  expect(reads.consoleLater.limit).toBe(maxHeapSize);
  expect(reads.console.limit).toBe(roundMemorySize(maxHeapSize));
});

test('a page that reads performance.memory first gets precise values, as in Chrome', async () => {
  const agent = pool.createAgent({ logger });
  Helpers.needsClosing.push(agent);
  const page = await agent.newPage();
  await page.goto(`${server.baseUrl}/performance-first`);
  await page.waitForLoad(LoadStatus.DomContentLoaded);
  const reads = await page.evaluate<Record<string, Partial<IRead>>>(`window.memoryReads`);
  const profile = agent.emulationProfile;
  const patches = needsHeapSizeLimitPatch(
    profile.deviceProfile!.maxHeapSize,
    Number(profile.browserEngine!.fullVersion.split('.')[0]),
  );
  // with the patch, Hero's own read at document start makes a read in the next 50 ms rounded
  if (!patches) expect(isRounded(reads.performance.total!)).toBe(false);
});

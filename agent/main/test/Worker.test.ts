import { BrowserUtils, TestLogger } from '@stag-org/unblocked-agent-testing';
import { TestServer } from './server';
import { Browser, BrowserContext, Page } from '../index';

/**
 * The 'worker' event fires as soon as Chrome attaches to a worker, before the worker has run its
 * script. Evaluating in the worker before then (fetch() on older Chrome, any Runtime.evaluate on
 * Chrome 158 on Windows) crashes Chrome's renderer ("Target closed"). worker.html sets
 * window.workerScriptRan when the worker's first message arrives, so wait for that on the page.
 */
async function waitForWorkerScript(page: Page): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    if (await page.evaluate<boolean>(`window.workerScriptRan === true`)) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error(`the page's worker did not run its script within 5 seconds`);
}

describe('Worker test', () => {
  let server: TestServer;
  let httpsServer: TestServer;
  let page: Page;
  let browser: Browser;
  let context: BrowserContext;

  beforeAll(async () => {
    server = await TestServer.create(0);
    httpsServer = await TestServer.createHTTPS(0);
    browser = BrowserUtils.createDefaultBrowser();
    await browser.launch();
    const logger = TestLogger.forTest(module);
    context = await browser.newContext({ logger });
  });

  afterEach(async () => {
    await page.close();
  });

  beforeEach(async () => {
    TestLogger.testNumber += 1;
    page = await context.newPage();
    server.reset();
    httpsServer.reset();
  });

  afterAll(async () => {
    await server.stop();
    await httpsServer.stop();
    await context.close();
    await browser.close();
  });

  it('Page.workers', async () => {
    await Promise.all([page.waitOn('worker'), page.goto(`${server.baseUrl}/worker/worker.html`)]);
    const worker = page.workers[0];
    expect(worker.url).toContain('worker.js');

    await waitForWorkerScript(page);
    expect(await worker.evaluate(`self.workerFunction()`)).toBe('worker function result');
    await page.goto(server.emptyPage);
    expect(page.workers.length).toBe(0);
  });

  // TODO re-enabled when runtime enabled or we have new console logging logic
  // biome-ignore lint/suspicious/noSkippedTests: skipped on purpose
  it.skip('should report console logs', async () => {
    const [message] = await Promise.all<{ message: string }>([
      page.waitOn('console'),
      page.evaluate(`(() => {
        new Worker(
          URL.createObjectURL(new Blob(['console.log(1)'], { type: 'application/javascript' })),
        );
      })()`),
    ]);
    expect(message.message).toBe('1');
  });

  it('should evaluate', async () => {
    const workerCreatedPromise = page.waitOn('worker');
    await page.evaluate(`(() => {
        new Worker(
          URL.createObjectURL(new Blob(['console.log(1)'], { type: 'application/javascript' })),
        );
    })()`);
    const { worker } = await workerCreatedPromise;
    expect(await worker.evaluate('1+1')).toBe(2);
  });

  // TODO re-enabled when runtime enabled or we have new console logging logic
  // biome-ignore lint/suspicious/noSkippedTests: skipped on purpose
  it.skip('should report errors', async () => {
    const errorPromise = new Promise<{ error: Error }>(resolve => page.on('page-error', resolve));
    await page.evaluate(
      `(() => {
        const blobFn =  \`setTimeout(() => {
          // Do a console.log just to check that we do not confuse it with an error.
          console.log('hey');
          throw new Error('this is my error');
        })\`;
        new Worker(
          URL.createObjectURL(new Blob([blobFn], { type: 'application/javascript' })),
        );
     })()`,
    );
    const { error } = await errorPromise;
    expect(error.stack).toContain('this is my error');
  });

  it("should not list Chrome's own extension service workers", async () => {
    // Chrome starts a built-in extension's service worker when a new browser context opens its
    // first page. Hero used to list it in that page's workers, which made worker counts flaky.
    const extensionContext = await browser.newContext({ logger: TestLogger.forTest(module) });
    const workerUrls: string[] = [];
    extensionContext.on('worker', ({ worker }) => workerUrls.push(worker.url));
    try {
      const extensionPage = await extensionContext.newPage();
      workerUrls.push(...extensionPage.workers.map(x => x.url));
      await extensionPage.goto(server.emptyPage);
      await new Promise(resolve => setTimeout(resolve, 500));
      workerUrls.push(...extensionPage.workers.map(x => x.url));
      expect(workerUrls.filter(x => x.startsWith('chrome-extension://'))).toEqual([]);
    } finally {
      await extensionContext.close();
    }
  });

  it('should clear upon navigation', async () => {
    await page.goto(server.emptyPage);
    const workerCreatedPromise = page.waitOn('worker');
    await page.evaluate(`(() => {
        new Worker(
          URL.createObjectURL(new Blob(['console.log(1)'], { type: 'application/javascript' })),
        );
    })()`);
    const { worker } = await workerCreatedPromise;
    expect(page.workers.length).toBe(1);
    let destroyed = false;
    worker.once('close', () => (destroyed = true));
    await page.goto(`${server.baseUrl}/one-style.html`);
    expect(destroyed).toBe(true);
    expect(page.workers.length).toBe(0);
  });

  it('should clear upon cross-process navigation', async () => {
    await page.goto(server.emptyPage);
    const workerCreatedPromise = page.waitOn('worker');
    await page.evaluate(`(() => {
        new Worker(
          URL.createObjectURL(new Blob(['console.log(1)'], { type: 'application/javascript' })),
        );
    })()`);
    const { worker } = await workerCreatedPromise;
    expect(page.workers.length).toBe(1);
    let destroyed = false;
    worker.once('close', () => (destroyed = true));
    await page.goto(`${server.crossProcessBaseUrl}/empty.html`);
    expect(destroyed).toBe(true);
    expect(page.workers.length).toBe(0);
  });

  it('should report network activity', async () => {
    const [workerEvent] = await Promise.all([
      page.waitOn('worker'),
      page.goto(`${server.baseUrl}/worker/worker.html`),
    ]);
    // fetch() in a worker whose script hasn't started yet crashes Chrome's renderer
    await waitForWorkerScript(page);
    const url = `${server.baseUrl}/one-style.css`;
    const requestPromise = page.waitOn(
      'resource-will-be-requested',
      x => x.resource.url.href === url,
    );
    await workerEvent.worker.evaluate(`(async () => {
        await fetch("${url}")
          .then(response => response.text())
          .then(console.log);
      })();`);
    const request = await requestPromise;
    expect(request.resource.url.href).toBe(url);
  });

  it('should report network activity on worker creation', async () => {
    // Chromium needs waitForDebugger enabled for this one.
    await page.goto(server.emptyPage);
    const url = `${server.baseUrl}/one-style.css`;
    const requestPromise = page.waitOn('resource-will-be-requested', x =>
      x.resource.url.href.includes('one-style.css'),
    );

    await page.evaluate(`(() => {
        new Worker(
          URL.createObjectURL(
            new Blob(
              [
  \`fetch("${url}").then(response => response.text()).then(console.log);\`
              ],
              { type: 'application/javascript' },
            ),
          ),
        );
      })();`);
    const request = await requestPromise;
    expect(request.resource.url.href).toBe(url);
  });

  it('forwards shared worker requests after its first page closes', async () => {
    server.setRoute('/shared-fetch.js', (_req, res) => {
      res.setHeader('Content-Type', 'text/javascript');
      res.end(`onconnect = event => {
        const port=event.ports[0];
        port.onmessage = async () => { await fetch('/worker-tail'); port.postMessage('done'); };
        port.postMessage('ready');
      };`);
    });
    server.setRoute('/worker-tail', (_req, res) => res.end('ok'));
    const other = await context.newPage();
    try {
      for (const owner of [page, other]) {
        await owner.goto(server.emptyPage);
        await owner.evaluate(`new Promise(resolve=>{
          window.shared = new SharedWorker('/shared-fetch.js');
          window.shared.port.onmessage=()=>resolve(true);
        })`);
      }
      await page.close();
      const seen = vi.fn();
      other.on('resource-will-be-requested', e => {
        if (e.resource.url.pathname === '/worker-tail') seen();
      });
      await other.evaluate(`new Promise(resolve=>{
        window.shared.port.onmessage=()=>resolve(true);
        window.shared.port.postMessage('go');
      })`);
      await vi.waitFor(() => expect(seen).toHaveBeenCalledOnce());
    } finally {
      await other.close();
    }
  });

  it('should survive shared worker restart', async () => {
    const page1 = await context.newPage();
    await page1.goto(server.url('/worker/shared-worker.html'));
    expect(await page1.evaluate('window.sharedWorkerResponsePromise')).toBe('echo:hello');
    await page1.close();

    const page2 = await context.newPage();
    await page2.goto(server.url('/worker/shared-worker.html'));
    expect(await page2.evaluate('window.sharedWorkerResponsePromise')).toBe('echo:hello');
    await page2.close();
  });
});

describe('Worker evaluateBeforeScriptExecution (#305)', () => {
  let server: TestServer;
  let browser: Browser;
  let context: BrowserContext;

  beforeAll(async () => {
    server = await TestServer.create(0);
    browser = BrowserUtils.createDefaultBrowser();
    await browser.launch();
    context = await browser.newContext({
      logger: TestLogger.forTest(module),
      hooks: {
        onNewWorker(worker) {
          // Chrome adds CacheStorage (and BarcodeDetector, GPU, USB, ...) only when the worker starts
          worker.evaluateBeforeScriptExecution(
            `self.atPause = { hadCacheStorage: 'CacheStorage' in self }; delete self.CacheStorage;`,
          );
          return worker.evaluate(`self.early = true`, true);
        },
      },
    });
  });

  afterAll(async () => {
    await server.stop();
    await context.close();
    await browser.close();
  });

  // `debugger` would stop the worker for good if the Debugger domain were still on when its script runs
  const report = `debugger;
const result = { early: self.early, atPause: self.atPause, hasCacheStorage: 'CacheStorage' in self };`;

  it('runs once the worker has all its globals, before its script, with the debugger off (service workers: at once)', async () => {
    server.setRoute('/late/dedicated.js', (_req, res) => {
      res.setHeader('content-type', 'application/javascript');
      res.end(`${report}\npostMessage(result);`);
    });
    server.setRoute('/late/shared.js', (_req, res) => {
      res.setHeader('content-type', 'application/javascript');
      res.end(`${report}\nonconnect = event => event.ports[0].postMessage(result);`);
    });
    server.setRoute('/late/service.js', (_req, res) => {
      res.setHeader('content-type', 'application/javascript');
      res.end(`${report}\nonmessage = event => event.source.postMessage(result);`);
    });
    server.setRoute('/late/page.html', (_req, res) => {
      res.setHeader('content-type', 'text/html');
      res.end(`<html><body><script>
  window.results = {};
  new Worker('/late/dedicated.js').onmessage = event => (results.dedicated = event.data);
  const shared = new SharedWorker('/late/shared.js');
  shared.port.onmessage = event => (results.shared = event.data);
  navigator.serviceWorker.onmessage = event => (results.service = event.data);
  navigator.serviceWorker.register('/late/service.js', { scope: '/late/' })
    .then(() => navigator.serviceWorker.ready)
    .then(registration => registration.active.postMessage('report'));
</script></body></html>`);
    });

    const page = await context.newPage();
    try {
      await page.goto(`${server.baseUrl}/late/page.html`);
      let results: Record<string, unknown> = {};
      for (let i = 0; i < 200; i += 1) {
        results = await page.evaluate<Record<string, unknown>>('window.results');
        if (results.dedicated && results.shared && results.service) break;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      const expected = { early: true, atPause: { hadCacheStorage: true }, hasCacheStorage: false };
      expect(results).toEqual({
        dedicated: expected,
        shared: expected,
        // not held: Hero attaches to a service worker through two sessions, and either can release it, so it gets the
        // expression at once, before Chrome adds its late globals
        service: { early: true, atPause: { hadCacheStorage: false }, hasCacheStorage: true },
      });
    } finally {
      await page.close();
    }
  }, 30e3);
});

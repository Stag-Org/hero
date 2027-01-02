import * as Helpers from '@stag-org/unblocked-agent-testing/helpers';
import { ITestKoaServer } from '@stag-org/unblocked-agent-testing/helpers';
import { defaultBrowserEngine, defaultHooks } from '@stag-org/unblocked-agent-testing/browserUtils';
import { Browser, Pool } from '@stag-org/unblocked-agent';
import BrowserContext from '@stag-org/unblocked-agent/lib/BrowserContext';
import { TestLogger } from '@stag-org/unblocked-agent-testing';
import BrowserEmulator from '../index';
import { getOverrideScript } from '../lib/DomOverridesBuilder';
import { InjectedScript } from '../interfaces/IBrowserEmulatorConfig';

let browser: Browser;
let pool: Pool;
let httpServer: ITestKoaServer;
let context: BrowserContext;
const logger = TestLogger.forTest(module);

beforeAll(async () => {
  browser = new Browser(defaultBrowserEngine, defaultHooks);
  Helpers.onClose(() => browser.close(), true);
  await browser.launch();
  context = await browser.newContext({ logger });
  Helpers.onClose(() => context.close().catch(() => null), true);
  pool = new Pool({ plugins: [BrowserEmulator] });
  Helpers.onClose(() => pool.close(), true);
  await pool.start();
  httpServer = await Helpers.runKoaServer(true);
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

test("a worker's uncaught error reaches the page's worker.onerror", async () => {
  httpServer.get('/worker-error.js', ctx => {
    ctx.set('content-type', 'application/javascript');
    ctx.body = `setTimeout(() => { throw new Error('broken worker'); }, 0);`;
  });
  const agent = pool.createAgent({ logger });
  Helpers.needsClosing.push(agent);
  const page = await agent.newPage();
  await page.goto(httpServer.baseUrl);
  const message = await page.evaluate<string>(`new Promise(resolve => {
    const worker = new Worker('/worker-error.js');
    worker.onerror = event => resolve(event.message);
    setTimeout(() => resolve('no error event'), 3000);
  })`);
  expect(message).toBe('Uncaught Error: broken worker');
});

test('a blob: SharedWorker starts where connect-src does not allow blob:', async () => {
  httpServer.get('/shared-worker-csp', ctx => {
    ctx.set('Content-Security-Policy', "worker-src blob:; connect-src 'self'");
    ctx.body = '<html><body></body></html>';
  });
  const page = await context.newPage();
  Helpers.onClose(() => page.close());
  const { script } = getOverrideScript(InjectedScript.SHAREDWORKER_PROTOTYPE);
  await page.addNewDocumentScript(script, false);
  await page.goto(`${httpServer.baseUrl}/shared-worker-csp`);
  const result = await page.evaluate<any>(`(async () => {
    const source = 'onconnect = event => event.ports[0].postMessage("connected")';
    const ask = url => new Promise(resolve => {
      try {
        const worker = new SharedWorker(url);
        worker.onerror = () => resolve('error event');
        worker.port.onmessage = event => resolve(event.data);
      } catch (error) {
        resolve('threw ' + error.name);
      }
      setTimeout(() => resolve('timeout'), 5000);
    });
    const create = () => URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    const revoked = create();
    URL.revokeObjectURL(revoked);
    return { allowed: await ask(create()), revoked: await ask(revoked) };
  })()`);
  expect(result).toEqual({ allowed: 'connected', revoked: 'error event' });
});

test('console.assert reports failures and an undefined label stays the default one', async () => {
  const page = await context.newPage();
  Helpers.onClose(() => page.close());
  await page.addNewDocumentScript(getOverrideScript(InjectedScript.CONSOLE).script, false);
  await page.goto(httpServer.baseUrl);
  const calls: string[] = [];
  page.devtoolsSession.on('Runtime.consoleAPICalled', event => {
    calls.push(`${event.type}: ${event.args.map(x => x.value).join('|')}`);
  });
  await page.devtoolsSession.send('Runtime.enable');
  await page.evaluate(`(() => {
    console.assert(true, 'fine');
    console.assert({}, 'fine');
    console.assert(false, 'broken');
    console.assert(0, '%d items', '3.7', { a: 1 });
    console.assert();
    console.count();
    console.count(undefined);
    console.count('named');
    console.log('end', null);
  })()`);
  for (let i = 0; i < 50 && !calls.some(x => x.startsWith('log: end')); i += 1) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  expect(calls).toEqual([
    'assert: broken',
    'assert: %d items|3|[object Object]',
    'assert: console.assert',
    'count: default: 1',
    'count: default: 2',
    'count: named: 1',
    'log: end|',
  ]);
});

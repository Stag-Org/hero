/**
 * What a page can see of Hero's own helper code (#178): calls to built-ins it replaced after load, and changes to the
 * global scope's own properties.
 */
import { Helpers, TestLogger } from '@stag-org/unblocked-agent-testing';
import { ITestHttpServer } from '@stag-org/unblocked-agent-testing/helpers';
import Pool from '@stag-org/unblocked-agent/lib/Pool';
import { LoadStatus } from '@stag-org/unblocked-specification/agent/browser/Location';
import BrowserEmulator from '../index';

const logger = TestLogger.forTest(module);

let server: ITestHttpServer<any>;
let pool: Pool;
beforeAll(async () => {
  pool = new Pool({ plugins: [BrowserEmulator] });
  Helpers.onClose(() => pool.close(), true);
  await pool.start();
  server = await Helpers.runHttpsServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<html><body>observable</body></html>');
  }, true);
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

test("Hero's helpers call no built-in a page replaced, and leave self alone (#178)", async () => {
  const agent = pool.createAgent({ logger });
  Helpers.needsClosing.push(agent);
  const page = await agent.newPage();
  await page.goto(server.baseUrl);
  await page.waitForLoad(LoadStatus.DomContentLoaded);

  const seen = await page.evaluate<any>(`(async () => {
  const selfDescriptor = Object.getOwnPropertyDescriptor(self, 'self');
  const calls = [];
  const originalAt = Array.prototype.at;
  Array.prototype.at = function (...args) {
    calls.push('Array.prototype.at');
    return originalAt.apply(this, args);
  };
  const originalError = console.error;
  console.error = function (...args) {
    calls.push('console.error ' + String(args[0]));
  };
  Function.prototype.toString.call(navigator.permissions.query);
  document.cookie = 'observable=1';
  Object.getOwnPropertyNames(navigator);
  setTimeout(() => {
    throw new Error('uncaught');
  });
  Promise.reject(new Error('unhandled'));
  await new Promise(resolve => setTimeout(resolve, 200));
  Array.prototype.at = originalAt;
  console.error = originalError;
  return {
    calls,
    selfIsAccessor: !!selfDescriptor && typeof selfDescriptor.get === 'function',
  };
})()`);
  expect(seen).toEqual({ calls: [], selfIsAccessor: true });
});

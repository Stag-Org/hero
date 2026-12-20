"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * What a page can see of Hero's own helper code (#178): calls to built-ins it replaced after load, and changes to the
 * global scope's own properties.
 */
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const Pool_1 = require("@stag-org/unblocked-agent/lib/Pool");
const Location_1 = require("@stag-org/unblocked-specification/agent/browser/Location");
const index_1 = require("../index");
const logger = unblocked_agent_testing_1.TestLogger.forTest(module);
let server;
let pool;
beforeAll(async () => {
    pool = new Pool_1.default({ plugins: [index_1.default] });
    unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
    await pool.start();
    server = await unblocked_agent_testing_1.Helpers.runHttpsServer((req, res) => {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<html><body>observable</body></html>');
    }, true);
});
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
afterEach(unblocked_agent_testing_1.Helpers.afterEach);
test("Hero's helpers call no built-in a page replaced, and leave self alone (#178)", async () => {
    const agent = pool.createAgent({ logger });
    unblocked_agent_testing_1.Helpers.needsClosing.push(agent);
    const page = await agent.newPage();
    await page.goto(server.baseUrl);
    await page.waitForLoad(Location_1.LoadStatus.DomContentLoaded);
    const seen = await page.evaluate(`(async () => {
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
//# sourceMappingURL=pageObservableHelpers.test.js.map
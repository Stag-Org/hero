import * as Helpers from '@stag-org/unblocked-agent-testing/helpers';
import { defaultBrowserEngine, defaultHooks } from '@stag-org/unblocked-agent-testing/browserUtils';
import { Browser } from '@stag-org/unblocked-agent';
import { TestLogger } from '@stag-org/unblocked-agent-testing';
import DomOverridesBuilder from '../lib/DomOverridesBuilder';

const logger = TestLogger.forTest(module);
let browser: Browser;
beforeAll(async () => {
  browser = new Browser(defaultBrowserEngine, defaultHooks);
  Helpers.onClose(() => browser.close(), true);
  await browser.launch();
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

// A new window or frame can get the page script both on creation and by evaluation (O12.45)
test('the page overrides run once when their script is evaluated twice in one document', async () => {
  const context = await browser.newContext({ logger });
  Helpers.onClose(() => context.close());
  const httpServer = await Helpers.runKoaServer(true);
  httpServer.get('/', ctx => {
    ctx.body = '<html><body></body></html>';
  });
  const builder = new DomOverridesBuilder();
  builder.addPageScript('function main() { self.runCount = (self.runCount ?? 0) + 1; }', {});
  const { script } = builder.build('page');

  const page = await context.newPage();
  await page.addNewDocumentScript(script, false);
  await page.navigate(httpServer.baseUrl);
  await page.mainFrame.waitForLoad();
  expect(await page.evaluate('self.runCount')).toBe(1);

  const toString = 'Function.prototype.toString.call(Function.prototype.toString)';
  const before = await page.evaluate(toString);
  await page.evaluate(script);
  expect(await page.evaluate('self.runCount')).toBe(1);
  expect(await page.evaluate(toString)).toBe(before);

  // a new document is a new global scope
  await page.reload();
  await page.mainFrame.waitForLoad();
  expect(await page.evaluate('self.runCount')).toBe(1);
});

import * as Helpers from '@stag-org/unblocked-agent-testing/helpers';
import { inspect } from 'util';
import Log from '@stag-org/commons/lib/Logger';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { Browser } from '@stag-org/unblocked-agent';
import { defaultHooks } from '@stag-org/unblocked-agent-testing/browserUtils';
import DomOverridesBuilder, { getOverrideScript } from '../lib/DomOverridesBuilder';
// @ts-ignore
import { replaceFunction, main } from '../injected-scripts/_utils';
import BrowserEmulator from '../index';
import DomExtractorFunction = require('./DomExtractor');

// a constructor function, which TypeScript 7 no longer reads as a class (it is also run in pages, so stays one)
const DomExtractor = DomExtractorFunction as unknown as new (
  selfName: string,
) => { run(window: unknown, name: string): Promise<string> };
import { InjectedScript } from '../interfaces/IBrowserEmulatorConfig';

const { log } = Log(module);
const selectBrowserMeta = BrowserEmulator.selectBrowserMeta();

let browser: Browser;
beforeEach(Helpers.beforeEach);
beforeAll(async () => {
  browser = new Browser(selectBrowserMeta.browserEngine, defaultHooks);
  Helpers.onClose(() => browser.close(), true);
  await browser.launch();
});

afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

const debug = process.env.DEBUG || false;

test('should be able to override a function', async () => {
  class TestClass {
    public doSomeWork(param: string) {
      return `${param} nope`;
    }
  }
  const holder = {
    tester: new TestClass(),
  };
  const win = {
    TestClass,
    holder,
  };

  main({ callback: () => {}, sourceUrl: 'test', hiddenKey: 'test-key', targetType: 'node' });

  // @ts-ignore
  global.self = this;
  const hierarchy = JSON.parse(await new DomExtractor('window').run(win, 'win')).window;
  if (debug) console.log(inspect(hierarchy, false, null, true));
  expect(win.holder.tester.doSomeWork('we')).toBe('we nope');

  replaceFunction(win.TestClass.prototype, 'doSomeWork', (target, thisArg, args) => {
    return `${target.apply(thisArg, args)} yep`;
  });

  const afterHierarchy = JSON.parse(await new DomExtractor('window').run(win, 'win')).window;
  if (debug) console.log(inspect(afterHierarchy, false, null, true));

  expect(win.holder.tester.doSomeWork('oh')).toBe('oh nope yep');
  expect(afterHierarchy.TestClass.prototype.doSomeWork._$invocation).toBe('undefined nope yep');
  // these 2 will now be different in the structure
  delete hierarchy.TestClass.prototype.doSomeWork._$invocation;
  delete afterHierarchy.TestClass.prototype.doSomeWork._$invocation;
  expect(hierarchy).toStrictEqual(afterHierarchy);
});

test('should override a function and clean error stacks', async () => {
  const httpServer = await Helpers.runHttpServer();
  const context = await browser.newContext({ logger: log as IBoundLog });
  Helpers.onClose(() => context.close());
  const page = await context.newPage();

  page.on('page-error', console.log);
  if (debug) {
    page.on('console', console.log);
  }
  const overrides = getOverrideScript(InjectedScript.NAVIGATOR_DEVICE_MEMORY, {
    memory: '4gb',
  });
  await page.addNewDocumentScript(overrides.script, false);
  await Promise.all([
    page.navigate(httpServer.baseUrl),
    page.mainFrame.waitOn('frame-lifecycle', ev => ev.name === 'DOMContentLoaded'),
  ]);

  const worksOnce = await page.evaluate(
    `navigator.permissions.query({ name: 'geolocation' }).then(x => x.state)`,
  );
  expect(worksOnce).toBeTruthy();

  const perms = await page.evaluate(`(async () => {
    try {
      await navigator.permissions.query()
    } catch(err) {
      return err.stack;
    }
  })();`);
  expect(perms).not.toContain(overrides.scriptName);
  expect(perms).not.toMatch(/anonymous-\d/);
});

test('a multiline error preserves its message and counts only stack frames', async () => {
  const server = await Helpers.runHttpServer();
  const context = await browser.newContext({ logger: log as IBoundLog });
  Helpers.onClose(() => context.close());
  const page = await context.newPage();
  const { script } = getOverrideScript(InjectedScript.ERROR, {
    applyStackTraceLimit: true,
    removeInjectedLines: false,
    fixConsoleStack: false,
  });
  await page.addNewDocumentScript(script, false);
  await page.goto(server.baseUrl);
  const message = Array.from({ length: 12 }, (_, i) => 'line' + i).join('\n');
  const stack = await page.evaluate<string>(
    `(()=>{Error.stackTraceLimit=1;function example(){return new Error(${JSON.stringify(message)}).stack} return example()})()`,
  );
  expect(stack.split('\n').slice(0, 12).join('\n')).toBe('Error: ' + message);
  expect(stack.split('\n').slice(12)).toEqual([expect.stringContaining('example')]);
});

test('should be able to combine multiple single instance overrides', async () => {
  class TestClass {
    public doSomeWork(param: string) {
      return `${param} nope`;
    }
  }

  const a = new TestClass();
  const b = new TestClass();
  const c = new TestClass();

  replaceFunction(TestClass.prototype, 'doSomeWork', () => 'base');
  replaceFunction(a, 'doSomeWork', t => 'a', { onlyForInstance: true });
  replaceFunction(b, 'doSomeWork', () => 'b', { onlyForInstance: true });

  expect(a.doSomeWork('')).toBe('a');
  expect(b.doSomeWork('')).toBe('b');
  expect(c.doSomeWork('')).toBe('base');
  expect(a.doSomeWork === b.doSomeWork && b.doSomeWork === c.doSomeWork).toBeTruthy();
});

test('gives each session its own script name and hidden key (#43)', () => {
  const first = new DomOverridesBuilder();
  const second = new DomOverridesBuilder();
  expect(first.scriptName).not.toBe(second.scriptName);
  expect(first.hiddenKey).not.toBe(second.hiddenKey);
  expect(first.scriptName).toMatch(/^chunk-[0-9a-f]{8}\.js$/);
  expect(first.hiddenKey.length).toBeGreaterThanOrEqual(20);

  first.add(InjectedScript.NAVIGATOR_DEVICE_MEMORY, { memory: '4gb' });
  const { script } = first.build('page');
  expect(script).not.toMatch(/<anonymous-/);
  expect(script).toContain(`//# sourceURL=${first.scriptName}`);
  // the key is only handed to the scripts, never used as a name
  expect(script.match(/\/\/# sourceURL=.*/g)).toEqual([`//# sourceURL=${first.scriptName}`]);
  expect(first.scriptName).not.toContain(first.hiddenKey);
});

test('a custom script without a callback needs no callback registration', () => {
  const builder = new DomOverridesBuilder();
  builder.addPageScript('void 0;', {});
  expect(builder.build().callbacks).toHaveLength(0);
  const fn = vi.fn();
  builder.addPageScript('void 0;', { callbackName: 'observe' }, fn);
  expect(builder.build().callbacks).toEqual([{ name: 'observe', fn }]);
});

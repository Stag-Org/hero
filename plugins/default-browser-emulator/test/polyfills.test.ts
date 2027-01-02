import { inspect } from 'util';
import * as Helpers from '@stag-org/unblocked-agent-testing/helpers';
import { ITestKoaServer } from '@stag-org/unblocked-agent-testing/helpers';
import { defaultBrowserEngine, defaultHooks } from '@stag-org/unblocked-agent-testing/browserUtils';
import { Browser } from '@stag-org/unblocked-agent';
import BrowserContext from '@stag-org/unblocked-agent/lib/BrowserContext';
import { TestLogger } from '@stag-org/unblocked-agent-testing';
import DomOverridesBuilder, { getOverrideScript } from '../lib/DomOverridesBuilder';
import setWorkerDomOverrides from '../lib/setWorkerDomOverrides';
import IBrowserData from '../interfaces/IBrowserData';
import DomExtractor = require('./DomExtractor');
import { InjectedScript } from '../interfaces/IBrowserEmulatorConfig';

let browser: Browser;
let httpServer: ITestKoaServer;
let context: BrowserContext;
beforeEach(Helpers.beforeEach);
beforeAll(async () => {
  browser = new Browser(defaultBrowserEngine, defaultHooks);
  Helpers.onClose(() => browser.close(), true);
  await browser.launch();

  context = await browser.newContext({ logger: TestLogger.forTest(module) });
  Helpers.onClose(() => context.close().catch(), true);
  httpServer = await Helpers.runKoaServer(true);
});

afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

const debug = process.env.DEBUG || false;
const domExtractorEvalTimeout = 120e3;
const domExtractorTestTimeout = 180e3;

test(
  'it should be able to add polyfills',
  async () => {
    if (browser.engine.fullVersion.split('.')[0] === '115') {
      expect(true).toBe(true);
      return;
    }

    const page = await createPage();

    const objectTestProperties: Record<string, unknown> = {
      length: {
        _$type: 'number',
        _$flags: 'c',
        _$value: 0,
      },
      name: {
        _$type: 'string',
        _$flags: 'c',
        _$value: 'ObjectTest',
      },
      arguments: {
        _$type: 'object',
        _$flags: '',
        _$value: null,
      },
      caller: {
        _$type: 'object',
        _$flags: '',
        _$value: null,
      },
      prototype: {
        _$protos: ['Object.prototype'],
        creationTime: {
          _$flags: 'ce',
          _$accessException: 'TypeError: Illegal invocation',
          _$get: 'function get creationTime() { [native code] }',
          _$getToStringToString: 'function toString() { [native code] }',
        },
        'Symbol(Symbol.toStringTag)': {
          _$type: 'string',
          _$flags: 'c',
          _$value: 'ObjectTest',
        },
        _$type: 'object',
        _$flags: '',
      },
      'new()': {
        _$protos: ['ObjectTest.prototype', 'Object.prototype'],
        _$type: 'constructor',
      },
      _$type: 'function',
      _$function: 'function ObjectTest() { [native code] }',
      _$flags: 'cw',
      _$value: 'function ObjectTest() { [native code] }',
      _$invocation: "TypeError: Cannot read property '0' of undefined",
    };
    if (browser.majorVersion >= 139) {
      delete objectTestProperties.arguments;
      delete objectTestProperties.caller;
    }
    const chromeProperty = {
      _$flags: 'ce',
      _$type: 'string',
      _$value: 'I am chrome',
    };
    await page.addNewDocumentScript(
      getOverrideScript(InjectedScript.POLYFILL_ADD, {
        itemsToAdd: [
          {
            path: 'window',
            propertyName: 'chromey',
            prevProperty: 'Atomics',
            property: chromeProperty,
          },
          {
            path: 'window',
            propertyName: 'ObjectTest',
            prevProperty: 'chromey',
            property: objectTestProperties,
          },
        ],
      }).script,
      false,
    );
    await Promise.all([
      page.navigate(httpServer.baseUrl),
      page.mainFrame.waitOn('frame-lifecycle', event => event.name === 'load'),
    ]);

    const json = await page.mainFrame.evaluate(
      `new (${DomExtractor.toString()})('window').run(window, 'window', ['windowKeys','chromey','ObjectTest'])`,
      { timeoutMs: domExtractorEvalTimeout },
    );
    const result = JSON.parse(json as any);

    const windowKeys = result.windowKeys;
    const window = result.window;
    // test chrome property
    if (debug) {
      console.log('chromey', inspect(window.chromey, false, null, true));
    }
    expect(window.chromey).toStrictEqual(chromeProperty);
    expect(windowKeys.indexOf('chromey')).toBe(windowKeys.indexOf('Atomics') + 1);

    // test ObjectTest property
    if (debug) {
      console.log('ObjectTest', inspect(window.ObjectTest, false, null, true));
    }
    expect(window.ObjectTest).toStrictEqual(objectTestProperties);
    expect(windowKeys.indexOf('ObjectTest')).toBe(windowKeys.indexOf('chromey') + 1);
  },
  domExtractorTestTimeout,
);

test('it should be able to remove properties', async () => {
  const page = await createPage();

  await page.addNewDocumentScript(
    getOverrideScript(InjectedScript.POLYFILL_REMOVE, {
      itemsToRemove: [
        { path: 'window', propertyName: 'Atomics' },
        { path: 'window.Array', propertyName: 'from' },
      ],
    }).script,
    false,
  );
  await Promise.all([
    page.navigate(httpServer.baseUrl),
    page.mainFrame.waitOn('frame-lifecycle', event => event.name === 'load'),
  ]);

  expect(await page.mainFrame.evaluate(`!!window.Atomics`)).not.toBeTruthy();
  expect(await page.mainFrame.evaluate(`!!Array.from`)).not.toBeTruthy();
});

test('it should be able to change properties', async () => {
  const page = await createPage();

  await page.addNewDocumentScript(
    getOverrideScript(InjectedScript.POLYFILL_MODIFY, {
      itemsToModify: [
        {
          path: 'window.Navigator.prototype.registerProtocolHandler.name',
          propertyName: '_$value',
          property: 'notTheRightName',
        },
        {
          path: 'window.Navigator.prototype.registerProtocolHandler',
          propertyName: '_$function',
          property: 'function registerProtocolHandler() { [unnative code] }',
        },
      ],
    }).script,
    false,
  );
  await Promise.all([
    page.navigate(httpServer.baseUrl),
    page.mainFrame.waitOn('frame-lifecycle', event => event.name === 'load'),
  ]);

  const protocolToString = await page.mainFrame.evaluate(
    `window.Navigator.prototype.registerProtocolHandler.toString()`,
  );
  const protocolName = await page.mainFrame.evaluate(
    `window.Navigator.prototype.registerProtocolHandler.name`,
  );

  expect(protocolName).toBe('notTheRightName');
  expect(protocolToString).toBe('function registerProtocolHandler() { [unnative code] }');
});

test('it should be able to add, remove and change symbol properties', async () => {
  const page = await createPage();
  const addSymbols = getOverrideScript(InjectedScript.POLYFILL_ADD, {
    itemsToAdd: [
      {
        path: 'window.Navigator.prototype',
        propertyName: 'Symbol(Symbol.iterator)',
        prevProperty: 'Symbol(Symbol.toStringTag)',
        property: { _$type: 'string', _$flags: 'c', _$value: 'added' },
      },
    ],
  });
  const removeSymbols = getOverrideScript(InjectedScript.POLYFILL_REMOVE, {
    itemsToRemove: [{ path: 'window.Headers.prototype', propertyName: 'Symbol(Symbol.iterator)' }],
  });
  const changeSymbols = getOverrideScript(InjectedScript.POLYFILL_MODIFY, {
    itemsToModify: [
      {
        path: 'window.Navigator.prototype.Symbol(Symbol.toStringTag)',
        propertyName: '_$value',
        property: 'OtherNavigator',
      },
      {
        path: 'window.URLSearchParams.prototype.Symbol(Symbol.iterator).name',
        propertyName: '_$value',
        property: 'otherName',
      },
    ],
  });
  for (const { script } of [addSymbols, removeSymbols, changeSymbols])
    await page.addNewDocumentScript(script, false);
  await Promise.all([
    page.navigate(httpServer.baseUrl),
    page.mainFrame.waitOn('frame-lifecycle', event => event.name === 'load'),
  ]);

  expect(
    await page.mainFrame.evaluate(`({
      added: Navigator.prototype[Symbol.iterator],
      names: Object.getOwnPropertyNames(Navigator.prototype).filter(x => x.includes('Symbol')),
      removed: Symbol.iterator in Headers.prototype,
      changed: Navigator.prototype[Symbol.toStringTag],
      changedName: URLSearchParams.prototype[Symbol.iterator].name,
    })`),
  ).toEqual({
    added: 'added',
    names: [],
    removed: false,
    changed: 'OtherNavigator',
    changedName: 'otherName',
  });
});

test('it should be able to change property order', async () => {
  const page = await createPage();

  const startNavigatorKeys = (await page.mainFrame.evaluate(
    `Object.keys(window.Navigator.prototype)`,
  )) as string[];

  await page.addNewDocumentScript(
    getOverrideScript(InjectedScript.POLYFILL_REORDER, {
      itemsToReorder: [
        {
          path: 'window.Navigator.prototype',
          propertyName: startNavigatorKeys[10],
          throughProperty: startNavigatorKeys[12],
          prevProperty: startNavigatorKeys[1],
        },
        {
          path: 'window.Navigator.prototype',
          propertyName: startNavigatorKeys[18],
          throughProperty: startNavigatorKeys[18],
          prevProperty: startNavigatorKeys[12],
        },
      ],
    }).script,
    false,
  );
  await new Promise(setImmediate);
  await Promise.all([
    page.navigate(httpServer.baseUrl),
    page.mainFrame.waitOn('frame-lifecycle', event => event.name === 'load'),
  ]);

  const keyOrder = (await page.mainFrame.evaluate(
    `Object.keys(window.Navigator.prototype)`,
  )) as string[];

  const prop1Index = keyOrder.indexOf(startNavigatorKeys[10]);
  expect(keyOrder[prop1Index - 1]).toBe(startNavigatorKeys[1]);

  const prop2Index = keyOrder.indexOf(startNavigatorKeys[18]);
  expect(keyOrder[prop2Index - 1]).toBe(startNavigatorKeys[12]);
});

test('it should be able to change window property order', async () => {
  const page = await createPage();
  const windowKeys = (await page.mainFrame.evaluate(`Object.keys(window)`)) as string[];

  const itemsToReorder = [
    {
      path: 'window',
      propertyName: windowKeys[10],
      throughProperty: windowKeys[12],
      prevProperty: windowKeys[1],
    },
    {
      path: 'window',
      propertyName: windowKeys[18],
      throughProperty: windowKeys[18],
      prevProperty: windowKeys[12],
    },
    {
      path: 'window',
      propertyName: windowKeys[25],
      throughProperty: windowKeys[50],
      prevProperty: windowKeys[23],
    },
  ];
  await page.addNewDocumentScript(
    getOverrideScript(InjectedScript.POLYFILL_REORDER, {
      itemsToReorder,
    }).script,
    false,
  );
  await Promise.all([
    page.navigate(httpServer.baseUrl),
    page.mainFrame.waitOn('frame-lifecycle', event => event.name === 'load'),
  ]);
  const windowKeysAfter = (await page.mainFrame.evaluate(`Object.keys(window)`)) as string[];

  const prop1Index = windowKeysAfter.indexOf(windowKeys[10]);
  expect(windowKeysAfter[prop1Index - 1]).toBe(windowKeys[1]);

  const prop2Index = windowKeysAfter.indexOf(windowKeys[18]);
  expect(windowKeysAfter[prop2Index - 1]).toBe(windowKeys[12]);

  const prop3Index = windowKeysAfter.indexOf(windowKeys[25]);
  expect(windowKeysAfter[prop3Index - 1]).toBe(windowKeys[23]);

  expect(windowKeysAfter.indexOf(windowKeys[26])).toBe(prop3Index + 1);
  expect(windowKeysAfter.indexOf(windowKeys[50])).toBe(prop3Index + 25);
}, 10e3);

test('workers get the polyfill for their kind of worker (#271)', async () => {
  const byWorkerType = {
    'dedicated-worker': {
      add: [
        {
          path: 'window',
          propertyName: 'DedicatedOnly',
          prevProperty: 'WebAssembly',
          property: { _$type: 'number', _$flags: 'cw', _$value: 7 },
        },
      ],
      // a member every worker has on every host (Chrome on macOS has no Notification image) (#304)
      remove: [{ path: 'window.TextEncoder.prototype', propertyName: 'encodeInto' }],
    },
    'shared-worker': {
      add: [
        {
          path: 'window',
          propertyName: 'SharedOnly',
          prevProperty: 'WebAssembly',
          property: { _$type: 'number', _$flags: 'cw', _$value: 8 },
        },
      ],
    },
  };
  const read = `({
    dedicatedOnly: self.DedicatedOnly,
    sharedOnly: self.SharedOnly,
    hasEncodeInto: 'encodeInto' in TextEncoder.prototype,
    afterWebAssembly: Object.getOwnPropertyNames(self)[Object.getOwnPropertyNames(self).indexOf('WebAssembly') + 1],
  })`;
  for (const type of ['worker', 'shared_worker'] as const) {
    const builder = new DomOverridesBuilder();
    builder.add(InjectedScript.WORKER_POLYFILL, { byWorkerType }, true);
    const { script } = builder.build(type);
    httpServer.get(`/worker-polyfill/${type}.js`, ctx => {
      ctx.set('content-type', 'application/javascript');
      ctx.body =
        type === 'worker'
          ? `${script}\npostMessage(${read});`
          : `${script}\nonconnect = event => event.ports[0].postMessage(${read});`;
    });
  }
  httpServer.get('/worker-polyfill', ctx => {
    ctx.body = `<html><body><script>
  window.results = {};
  new Worker('/worker-polyfill/worker.js').onmessage = event => (results.dedicated = event.data);
  const shared = new SharedWorker('/worker-polyfill/shared_worker.js');
  shared.port.onmessage = event => (results.shared = event.data);
</script></body></html>`;
  });

  const page = await createPage();
  await page.navigate(`${httpServer.baseUrl}/worker-polyfill`);
  await page.mainFrame.waitForLoad();
  let results: any = {};
  for (let i = 0; i < 50 && !(results.dedicated && results.shared); i += 1) {
    await new Promise(resolve => setTimeout(resolve, 100));
    results = await page.evaluate<any>('window.results');
  }
  expect(results.dedicated).toEqual({
    dedicatedOnly: 7,
    hasEncodeInto: false,
    afterWebAssembly: 'DedicatedOnly',
  });
  expect(results.shared).toEqual({
    sharedOnly: 8,
    hasEncodeInto: true,
    afterWebAssembly: 'SharedOnly',
  });
});

test('the worker polyfill reaches globals Chrome installs when the worker starts (#305)', async () => {
  // Cache and CacheStorage are among the ~90 globals a worker waiting for the debugger doesn't have yet
  const polyfill = {
    remove: [{ path: 'window', propertyName: 'CacheStorage' }],
    add: [
      {
        path: 'window',
        propertyName: 'AfterCache',
        prevProperty: 'Cache',
        property: { _$type: 'number', _$flags: 'cw', _$value: 9 },
      },
    ],
  };
  // service workers get their polyfill at once (see Worker.evaluateBeforeScriptExpressionsNow)
  const byWorkerType = { 'dedicated-worker': polyfill, 'shared-worker': polyfill };
  const builder = new DomOverridesBuilder();
  builder.add(
    InjectedScript.WORKER_POLYFILL,
    { byWorkerType, deferUntilBeforeScriptExecution: true },
    true,
  );
  const data = { workerDomPolyfill: byWorkerType } as unknown as IBrowserData;
  const workerContext = await browser.newContext({
    logger: TestLogger.forTest(module),
    hooks: { onNewWorker: worker => setWorkerDomOverrides(builder, data, worker) },
  });
  Helpers.onClose(() => workerContext.close().catch(), true);

  const read = `({
    hasCacheStorage: 'CacheStorage' in self,
    afterCache: Object.getOwnPropertyNames(self)[Object.getOwnPropertyNames(self).indexOf('Cache') + 1],
  })`;
  const scripts = {
    dedicated: `postMessage(${read});`,
    shared: `onconnect = event => event.ports[0].postMessage(${read});`,
  };
  for (const [kind, body] of Object.entries(scripts)) {
    httpServer.get(`/late-globals/${kind}.js`, ctx => {
      ctx.set('content-type', 'application/javascript');
      ctx.body = body;
    });
  }
  httpServer.get('/late-globals/page', ctx => {
    ctx.body = `<html><body><script>
  window.results = {};
  new Worker('/late-globals/dedicated.js').onmessage = event => (results.dedicated = event.data);
  new SharedWorker('/late-globals/shared.js').port.onmessage = event => (results.shared = event.data);
</script></body></html>`;
  });

  const page = await workerContext.newPage();
  Helpers.onClose(() => page.close());
  await page.navigate(`${httpServer.baseUrl}/late-globals/page`);
  await page.mainFrame.waitForLoad();
  let results: any = {};
  for (let i = 0; i < 100 && !(results.dedicated && results.shared); i += 1) {
    await new Promise(resolve => setTimeout(resolve, 100));
    results = await page.evaluate<any>('window.results');
  }
  const expected = { hasCacheStorage: false, afterCache: 'AfterCache' };
  expect(results).toEqual({ dedicated: expected, shared: expected });
}, 30e3);

async function createPage() {
  const page = await context.newPage();
  Helpers.onClose(() => page.close());
  page.on('page-error', console.log);
  if (debug) {
    page.on('console', console.log);
  }
  return page;
}

test('async replays resolve to arrays and objects, not their recorded text (#175)', async () => {
  const method = (name: string, invocation: string) => ({
    length: { _$type: 'number', _$flags: 'c', _$value: 0 },
    name: { _$type: 'string', _$flags: 'c', _$value: name },
    _$type: 'function',
    _$function: `function ${name}() { [native code] }`,
    _$invocation: invocation,
    _$isAsync: true,
    _$flags: 'cew',
    _$value: `function ${name}() { [native code] }`,
  });
  const page = await createPage();
  await page.addNewDocumentScript(
    getOverrideScript(InjectedScript.POLYFILL_ADD, {
      itemsToAdd: [
        {
          path: 'window',
          propertyName: 'AsyncReplays',
          prevProperty: 'Atomics',
          property: {
            _$type: 'object',
            _$flags: 'cw',
            formats: method('formats', '[aztec,code_128,qr_code]'),
            empty: method('empty', '[]'),
            emptyObject: method('emptyObject', '{}'),
            nested: method('nested', '{size: 2,items: [1,true,null,text]}'),
            notAnArray: method('notAnArray', '[object Navigator]'),
            fails: method('fails', 'NotAllowedError: denied'),
          },
        },
      ],
    }).script,
    false,
  );
  await Promise.all([
    page.navigate(httpServer.baseUrl),
    page.mainFrame.waitOn('frame-lifecycle', event => event.name === 'load'),
  ]);
  const result = await page.mainFrame.evaluate<any>(
    `(async () => {
      const formats = await AsyncReplays.formats();
      formats.push('changed');
      return {
        formats,
        again: await AsyncReplays.formats(),
        isArray: Array.isArray(await AsyncReplays.empty()),
        empty: await AsyncReplays.empty(),
        emptyObject: await AsyncReplays.emptyObject(),
        nested: await AsyncReplays.nested(),
        notAnArray: await AsyncReplays.notAnArray(),
        fails: await AsyncReplays.fails().then(
          () => 'resolved',
          () => 'rejected',
        ),
      };
    })()`,
  );
  expect(result).toEqual({
    formats: ['aztec', 'code_128', 'qr_code', 'changed'],
    again: ['aztec', 'code_128', 'qr_code'],
    isArray: true,
    empty: [],
    emptyObject: {},
    nested: { size: 2, items: [1, true, null, 'text'] },
    notAnArray: '[object Navigator]',
    fails: 'rejected',
  });
});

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

// runs the injected scripts before the page's own, and reads an expression
async function readWith(
  overrides: { name: InjectedScript; args: any }[],
  expression: string,
): Promise<any> {
  const builder = new DomOverridesBuilder();
  for (const { name, args } of overrides) builder.add(name, args);
  const page = await createPage();
  await page.addNewDocumentScript(builder.build('page').script, false);
  await Promise.all([
    page.navigate(httpServer.baseUrl),
    page.mainFrame.waitOn('frame-lifecycle', event => event.name === 'load'),
  ]);
  return await page.mainFrame.evaluate<any>(expression);
}

const addItem = (propertyName: string, property: any, rest: any = {}) => ({
  path: 'window',
  propertyName,
  prevProperty: 'Atomics',
  property,
  ...rest,
});
const numberProperty = { _$type: 'number', _$flags: 'cew', _$value: 1 };

test('added accessors return falsy recorded values and objects', async () => {
  const getter = (name: string, value?: any, rest: any = {}) =>
    addItem(name, {
      _$flags: 'ce',
      _$get: `function get ${name}() { [native code] }`,
      _$value: value,
      ...rest,
    });
  const result = await readWith(
    [
      {
        name: InjectedScript.POLYFILL_ADD,
        args: {
          itemsToAdd: [
            getter('isFalse', false),
            getter('isZero', 0),
            getter('isEmpty', ''),
            getter('isNull', null),
            getter('isText', 'text'),
            getter('isObject', undefined, {
              _$type: 'object',
              _$protos: ['EventTarget.prototype'],
              size: { _$type: 'number', _$flags: 'ce', _$value: 3 },
            }),
          ],
        },
      },
    ],
    `({
      values: [isFalse, isZero, isEmpty, isNull, isText],
      hasObject: 'isObject' in window,
      size: window.isObject?.size,
      isSame: window.isObject !== undefined && window.isObject === window.isObject,
      isEventTarget: window.isObject instanceof EventTarget,
      hasGetter: typeof Object.getOwnPropertyDescriptor(window, 'isObject')?.get,
    })`,
  );
  expect(result).toEqual({
    values: [false, 0, '', null, 'text'],
    hasObject: true,
    size: 3,
    isSame: true,
    isEventTarget: true,
    hasGetter: 'function',
  });
});

test('recorded DOMExceptions are replayed as DOMExceptions', async () => {
  const method = (invocation: string, isAsync: boolean) => ({
    _$type: 'function',
    _$function: 'function () { [native code] }',
    _$invocation: invocation,
    _$isAsync: isAsync,
    _$flags: 'cew',
  });
  const result = await readWith(
    [
      {
        name: InjectedScript.POLYFILL_ADD,
        args: {
          itemsToAdd: [
            addItem('failsLater', method('NotAllowedError: denied', true)),
            addItem('failsNow', method('InvalidStateError: too early', false)),
            addItem('typeError', method('TypeError: Illegal invocation', false)),
          ],
        },
      },
    ],
    `(async () => {
      const describe = error => [error.name, error.message, error instanceof DOMException, error.constructor.name];
      const caught = fn => { try { fn(); } catch (error) { return describe(error); } };
      return {
        later: await failsLater().catch(describe),
        now: caught(failsNow),
        typeError: caught(typeError),
      };
    })()`,
  );
  expect(result).toEqual({
    later: ['NotAllowedError', 'denied', true, 'DOMException'],
    now: ['InvalidStateError', 'too early', true, 'DOMException'],
    typeError: ['TypeError', 'Illegal invocation', false, 'TypeError'],
  });
});

test('an added object can have a symbol that is not a well-known one', async () => {
  const result = await readWith(
    [
      {
        name: InjectedScript.POLYFILL_ADD,
        args: {
          itemsToAdd: [
            addItem('withSymbols', {
              _$type: 'object',
              _$flags: 'cw',
              'Symbol(custom)': numberProperty,
              'Symbol(Symbol.toStringTag)': { _$type: 'string', _$flags: 'c', _$value: 'Tagged' },
            }),
          ],
        },
      },
    ],
    `({
      symbols: window.withSymbols && Object.getOwnPropertySymbols(withSymbols).map(String),
      tag: String(window.withSymbols),
    })`,
  );
  expect(result).toEqual({
    symbols: ['Symbol(custom)', 'Symbol(Symbol.toStringTag)'],
    tag: '[object Tagged]',
  });
});

test('members are added first, or last when the property they follow is missing', async () => {
  const path = 'window.AbortController.prototype';
  const result = await readWith(
    [
      {
        name: InjectedScript.POLYFILL_ADD,
        args: {
          itemsToAdd: [
            addItem('first', numberProperty, { path, prevProperty: '_$protos' }),
            addItem('second', numberProperty, { path, prevProperty: 'first' }),
            addItem('last', numberProperty, { path, prevProperty: 'notOnThisHost' }),
          ],
        },
      },
    ],
    `Object.getOwnPropertyNames(AbortController.prototype)`,
  );
  expect(result.slice(0, 2)).toEqual(['first', 'second']);
  expect(result[result.length - 1]).toBe('last');
  expect([...result].sort()).toEqual(
    ['abort', 'constructor', 'first', 'last', 'second', 'signal'].sort(),
  );
});

test('reorders leave other keys in place when a property is missing or not enumerable', async () => {
  const reorder = (propertyName: string, prevProperty: string | null, path = 'window') => ({
    path,
    propertyName,
    prevProperty,
    throughProperty: propertyName,
  });
  const result = await readWith(
    [
      {
        name: InjectedScript.POLYFILL_ADD,
        args: {
          itemsToAdd: [
            addItem('HiddenFirst', { _$type: 'number', _$flags: 'cw', _$value: 1 }),
            addItem('HiddenSecond', { _$type: 'number', _$flags: 'cw', _$value: 2 }),
            addItem('visible', numberProperty, { prevProperty: 'HiddenSecond' }),
          ],
        },
      },
      {
        name: InjectedScript.POLYFILL_REORDER,
        args: {
          itemsToReorder: [
            reorder('missing', 'Atomics'),
            reorder('origin', 'notOnThisHost'),
            reorder('closed', null),
            reorder('missing', 'abort', 'window.AbortController.prototype'),
          ],
        },
      },
    ],
    `(() => {
      const plain = document.body.appendChild(document.createElement('iframe')).contentWindow;
      const added = ['HiddenFirst', 'HiddenSecond', 'visible'];
      const unmoved = keys => keys.filter(x => !added.includes(x) && x !== 'closed');
      const before = {
        keys: unmoved(Reflect.ownKeys(window).filter(x => typeof x === 'string' && Object.getOwnPropertyDescriptor(window, x).enumerable)),
        names: unmoved(Reflect.ownKeys(window).filter(x => typeof x === 'string')),
      };
      const keys = Object.keys(window);
      const names = Object.getOwnPropertyNames(window);
      window.a = 1;
      window.b = 2;
      return {
        first: [keys[0], names[0]],
        afterAtomics: names.slice(names.indexOf('Atomics') + 1, names.indexOf('Atomics') + 4),
        otherKeysUnmoved: String(unmoved(keys)) === String(before.keys),
        otherNamesUnmoved: String(unmoved(names)) === String(before.names),
        lastKeys: Object.keys(window).slice(-2),
        prototype: String(Object.keys(AbortController.prototype)) === String(Object.keys(plain.AbortController.prototype)),
      };
    })()`,
  );
  expect(result).toEqual({
    first: ['closed', 'closed'],
    afterAtomics: ['HiddenSecond', 'visible', 'HiddenFirst'],
    otherKeysUnmoved: true,
    otherNamesUnmoved: true,
    lastKeys: ['a', 'b'],
    prototype: true,
  });
});

test('replaced key listings keep symbols and work without a receiver', async () => {
  const result = await readWith(
    [
      {
        name: InjectedScript.POLYFILL_ADD,
        args: { itemsToAdd: [addItem('visible', numberProperty)] },
      },
    ],
    `(() => {
      window[Symbol.for('app.state')] = 'state';
      const descriptors = Object.getOwnPropertyDescriptors(window);
      window.keys = {};
      window.getOwnPropertyNames = async function () {};
      const nativeKeys = Object.keys;
      const nativeNames = Object.getOwnPropertyNames;
      const attempt = fn => { try { return fn(); } catch (error) { return String(error); } };
      return {
        symbol: descriptors[Symbol.for('app.state')]?.value,
        symbols: Object.getOwnPropertySymbols(descriptors).length === Object.getOwnPropertySymbols(window).length,
        keys: attempt(() => nativeKeys({ x: 1 })),
        otherReceiver: attempt(() => nativeKeys.call({ keys: {} }, { x: 1 })),
        names: attempt(() => nativeNames({ y: 1 })),
      };
    })()`,
  );
  expect(result).toEqual({
    symbol: 'state',
    symbols: true,
    keys: ['x'],
    otherReceiver: ['x'],
    names: ['y'],
  });
});

const recordedAnswer = (path: string, object: string, property: any) => ({
  path,
  propertyName: `_$otherInvocation.${object}`,
  property,
});

test('a recorded answer is replayed only for the function it was recorded for', async () => {
  const result = await readWith(
    [
      {
        name: InjectedScript.POLYFILL_MODIFY,
        args: {
          itemsToModify: [
            recordedAnswer(
              'window.Node.prototype.hasChildNodes',
              'window.document.hasChildNodes',
              'recorded',
            ),
            recordedAnswer(
              'window.Node.prototype.contains',
              'window.document.body.contains',
              'body',
            ),
          ],
        },
      },
    ],
    `({
      recorded: [document.hasChildNodes(), document.body.contains()],
      // document and body are tracked, each for the other function
      documentContains: String(document.contains(document.body)),
      bodyHasChildNodes: String(document.body.hasChildNodes()),
    })`,
  );
  expect(result).toEqual({
    recorded: ['recorded', 'body'],
    documentContains: 'true',
    bodyHasChildNodes: expect.stringMatching(/^(true|false)$/),
  });
});

test('a recorded path that is not on this host does not stop the others', async () => {
  const result = await readWith(
    [
      {
        name: InjectedScript.POLYFILL_MODIFY,
        args: {
          itemsToModify: [
            recordedAnswer('window.Array.prototype.join', 'window.Missing.new().join', 'x'),
            recordedAnswer('window.Array.prototype.join', 'window.missing.child.join', 'x'),
            recordedAnswer(
              'window.Node.prototype.hasChildNodes',
              'window.document.hasChildNodes',
              'recorded',
            ),
          ],
        },
      },
    ],
    `({ recorded: document.hasChildNodes(), join: [1, 2].join() })`,
  );
  expect(result).toEqual({ recorded: 'recorded', join: '1,2' });
});

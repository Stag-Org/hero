/**
 * Do the built-in functions and objects Hero's browser emulator replaces still look and behave like Chrome's? Each
 * check below is one line of page code that tells Hero apart from Chrome 158 (DoubleAgent found them: #71, #72,
 * #73). The page runs them after doing what makes Hero patch things (uncaught errors, unhandled rejections, reading
 * performance.memory), then the test reads the results through Hero's isolated world.
 *
 * Part of the Stealth Score tests (stealth-score/README.md). Opt-in: set HERO_STEALTH_SCORE=1. The "Stealth Score"
 * workflow runs it, when started by hand.
 *
 * Linux only, like stealthLeaks.test.ts: one session per emulated operating system, a few seconds each.
 */
import { Helpers, Hero } from '@stag-org/hero-testing';
import { defaultBrowserEngine } from '@stag-org/default-browser-emulator';

// Opt-in (HERO_STEALTH_SCORE=1), like the rest of the Stealth Score: the workflow runs it when started by hand.
const describeOnLinux =
  process.env.HERO_STEALTH_SCORE === '1' && process.platform === 'linux' ? describe : describe.skip;

interface IBuiltinChecks {
  // functions, getters and setters of built-in objects whose source isn't Chrome's "[native code]"
  nonNativeSource: string[];
  // properties of these prototypes defined again after the page started
  redefinedAfterStart: string[];
  // getters that don't throw "Illegal invocation" when read from their prototype
  gettersWithoutBrandCheck: string[];
  heroPreventedEvent: { defaultPrevented: boolean; returnValue: boolean } | null;
  pagePreventedEvent: { defaultPrevented: boolean; returnValue: boolean } | null;
  proxyHasPrototype: boolean;
  proxyOwnKeys: string[];
  emptySharedWorker: string;
  webAssemblyErrors: {
    name: string;
    inheritsError: boolean;
    stackTraceLimit: number;
    hasPrepareStackTrace: boolean;
  }[];
  stopDiagnosticLogging: string;
  // stack lines of errors thrown through replaced functions that belong neither to the page nor to Chrome
  foreignStackLines: string[];
  // what Function.prototype.toString(x) returns for strings a page could guess as a hidden key
  toStringWithGuessedKeys: string[];
}

// runs in the page: every check is plain page code, as a site would write it
function pageScript(): void {
  const descriptorsAtStart = new Map<string, PropertyDescriptor | undefined>();
  const watchedPrototypes: Record<string, any> = {
    'Event.prototype': Event.prototype,
    'NetworkInformation.prototype': (self as any).NetworkInformation?.prototype,
    'MemoryInfo.prototype': (performance as any).memory
      ? Object.getPrototypeOf((performance as any).memory)
      : undefined,
  };
  for (const [name, prototype] of Object.entries(watchedPrototypes)) {
    if (!prototype) continue;
    for (const key of Reflect.ownKeys(prototype)) {
      descriptorsAtStart.set(
        `${name}.${String(key)}`,
        Object.getOwnPropertyDescriptor(prototype, key),
      );
    }
  }

  const eventStates: Record<string, { defaultPrevented: boolean; returnValue: boolean }> = {};
  let rejections = 0;
  addEventListener('unhandledrejection', event => {
    rejections += 1;
    // what the page sees of an event nobody but Hero prevented
    if (rejections === 1) {
      eventStates.heroPrevented = {
        defaultPrevented: event.defaultPrevented,
        returnValue: event.returnValue,
      };
    }
    // and of one the page prevents itself
    if (rejections === 2) {
      event.preventDefault();
      eventStates.pagePrevented = {
        defaultPrevented: event.defaultPrevented,
        returnValue: event.returnValue,
      };
    }
  });

  function isNative(fn: Function): boolean {
    return /^function [^(]*\(\) \{ \[native code\] \}$/.test(Function.prototype.toString.call(fn));
  }

  function nonNativeSource(): string[] {
    const found: string[] = [];
    const checkObject = (path: string, object: any): void => {
      if (!object || (typeof object !== 'object' && typeof object !== 'function')) return;
      for (const key of Reflect.ownKeys(object)) {
        const descriptor = Object.getOwnPropertyDescriptor(object, key);
        for (const kind of ['value', 'get', 'set'] as const) {
          const fn = descriptor![kind];
          if (typeof fn === 'function' && !isNative(fn)) {
            found.push(`${path}.${String(key)}${kind === 'value' ? '' : ` (${kind})`}`);
          }
        }
      }
    };
    for (const name of Object.getOwnPropertyNames(self)) {
      let value: any;
      try {
        value = (self as any)[name];
      } catch {
        continue;
      }
      if (typeof value === 'function') {
        if (!isNative(value)) found.push(name);
        checkObject(name, value);
        checkObject(`${name}.prototype`, value.prototype);
      } else if (value && typeof value === 'object' && name[0] !== name[0].toLowerCase()) {
        // namespaces such as JSON, Math, Intl, WebAssembly, CSS
        checkObject(name, value);
      }
    }
    checkObject('console', console);
    return found;
  }

  function throwsIllegalInvocation(fn: () => any): boolean {
    try {
      fn();
      return false;
    } catch (error) {
      return error instanceof TypeError && error.message.includes('Illegal invocation');
    }
  }

  async function run(): Promise<IBuiltinChecks> {
    // what makes Hero patch things: unhandled rejections, an uncaught error, reading the memory objects
    void Promise.reject(new Error('first'));
    void Promise.reject(new Error('second'));
    setTimeout(() => {
      throw new Error('uncaught');
    });
    for (let i = 0; i < 2; i += 1) {
      void (performance as any).memory?.jsHeapSizeLimit;
      void (console as any).memory?.jsHeapSizeLimit;
    }
    await new Promise(resolve => setTimeout(resolve, 300));

    const redefinedAfterStart: string[] = [];
    for (const [name, prototype] of Object.entries(watchedPrototypes)) {
      if (!prototype) continue;
      for (const key of Reflect.ownKeys(prototype)) {
        const path = `${name}.${String(key)}`;
        const before = descriptorsAtStart.get(path);
        const after = Object.getOwnPropertyDescriptor(prototype, key);
        if (
          !before ||
          before.value !== after!.value ||
          before.get !== after!.get ||
          before.set !== after!.set
        ) {
          redefinedAfterStart.push(path);
        }
      }
    }

    const getters: [string, any, string][] = [
      ['Event.prototype', watchedPrototypes['Event.prototype'], 'defaultPrevented'],
      ['Event.prototype', watchedPrototypes['Event.prototype'], 'returnValue'],
      ['NetworkInformation.prototype', watchedPrototypes['NetworkInformation.prototype'], 'rtt'],
      ['MemoryInfo.prototype', watchedPrototypes['MemoryInfo.prototype'], 'jsHeapSizeLimit'],
    ];
    const gettersWithoutBrandCheck = getters
      .filter(([, prototype, key]) => {
        if (!prototype) return false;
        const getter = Object.getOwnPropertyDescriptor(prototype, key)!.get;
        return !throwsIllegalInvocation(() => getter!.call(prototype));
      })
      .map(([name, , key]) => `${name}.${key}`);

    let emptySharedWorker = 'not tested';
    if (typeof SharedWorker === 'function') {
      try {
        new (SharedWorker as any)();
        emptySharedWorker = 'created';
      } catch (error) {
        emptySharedWorker = `${(error as Error).name}: ${(error as Error).message}`;
      }
    }

    const webAssemblyErrors = ['CompileError', 'LinkError', 'RuntimeError', 'SuspendError']
      .filter(name => typeof (WebAssembly as any)[name] === 'function')
      .map(name => {
        const ErrorClass = (WebAssembly as any)[name];
        return {
          name,
          inheritsError: Object.getPrototypeOf(ErrorClass) === Error,
          stackTraceLimit: ErrorClass.stackTraceLimit,
          hasPrepareStackTrace: 'prepareStackTrace' in ErrorClass,
        };
      });

    let stopDiagnosticLogging = 'not tested';
    const PeerConnection = (self as any).RTCPeerConnection;
    if (typeof PeerConnection?.startDiagnosticLogging === 'function') {
      try {
        PeerConnection.startDiagnosticLogging();
        PeerConnection.stopDiagnosticLogging();
        stopDiagnosticLogging = 'ok';
      } catch (error) {
        stopDiagnosticLogging = `${(error as Error).name}: ${(error as Error).message}`;
      }
    }

    // errors thrown through functions Hero replaces: every stack line must be the page's or a built-in's
    const stacks: string[] = [];
    const collect = (error: any): void => {
      if (error?.stack) stacks.push(String(error.stack));
    };
    try {
      Function.prototype.toString.call({});
    } catch (error) {
      collect(error);
    }
    try {
      Object.getOwnPropertyDescriptor(Navigator.prototype, 'hardwareConcurrency')!.get!.call({});
    } catch (error) {
      collect(error);
    }
    await (navigator.permissions.query as any)().catch(collect);
    const foreignStackLines: string[] = [];
    for (const stack of stacks) {
      for (const line of stack.split('\n').slice(1)) {
        const isPage = line.includes(location.href);
        // built-in frames read "at Array.map (<anonymous>)" or "at new Promise (<anonymous>)", without a position
        const isBuiltin =
          /\(<anonymous>\)$/.test(line) || /^\s*at (async )?[\w$.<>\[\] ]+$/.test(line);
        if (!isPage && !isBuiltin) foreignStackLines.push(line.trim());
      }
    }

    const toStringWithGuessedKeys = [
      `<anonymous-0.5>`,
      `<anonymous-${Math.random()}>`,
      'testing',
      '',
    ].map(key => {
      const result = (Function.prototype.toString as any)(key);
      return typeof result === 'string' ? result : `${typeof result} returned`;
    });

    return {
      foreignStackLines,
      toStringWithGuessedKeys,
      nonNativeSource: nonNativeSource(),
      redefinedAfterStart,
      gettersWithoutBrandCheck,
      heroPreventedEvent: eventStates.heroPrevented ?? null,
      pagePreventedEvent: eventStates.pagePrevented ?? null,
      proxyHasPrototype: Object.prototype.hasOwnProperty.call(Proxy, 'prototype'),
      proxyOwnKeys: Reflect.ownKeys(Proxy).map(String),
      emptySharedWorker,
      webAssemblyErrors,
      stopDiagnosticLogging,
    };
  }

  addEventListener('load', async () => {
    const result = await run();
    document.querySelector('#out')!.textContent = JSON.stringify(result);
  });
}

const page = `<!doctype html><html><head><script>(${pageScript.toString()})();</script></head>
<body><pre id="out"></pre></body></html>`;

describeOnLinux('Stealth Score: built-ins Hero replaces look like Chrome 158', () => {
  let baseUrl: string;

  beforeAll(async () => {
    const httpsServer = await Helpers.runHttpsServer((req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(page);
    });
    baseUrl = httpsServer.baseUrl;
  });

  afterAll(Helpers.afterAll);

  // pinned to the default Chrome: the Chrome gate installs a second one (#244)
  const chromeMajor = Number(defaultBrowserEngine!.version.major);
  const chrome = `chrome >= ${chromeMajor} & chrome < ${chromeMajor + 1}`;
  describe.each([
    ['Windows 11', `~ ${chrome} & windows = 11`],
    ['macOS 15', `~ ${chrome} & mac = 15`],
  ])('%s profile', (_name, userAgent) => {
    let checks: IBuiltinChecks;

    beforeAll(async () => {
      const hero = new Hero({ userAgent });
      Helpers.needsClosing.push(hero);
      await hero.goto(`${baseUrl}/builtins`);
      await hero.waitForLoad('AllContentLoaded');
      const out = hero.document.querySelector('#out');
      for (let i = 0; i < 50; i += 1) {
        const text = await out.textContent;
        if (text) {
          checks = JSON.parse(text);
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      await hero.close();
    }, 60e3);

    test('#71: built-in functions show native source code', () => {
      expect(checks.nonNativeSource).toEqual([]);
    });

    test('#72: Event, MemoryInfo and NetworkInformation prototypes are not redefined after load', () => {
      expect(checks.redefinedAfterStart).toEqual([]);
    });

    test('#72: patched getters throw "Illegal invocation" on their prototype', () => {
      expect(checks.gettersWithoutBrandCheck).toEqual([]);
    });

    test('#72: the page does not see that Hero prevented an unhandled rejection', () => {
      expect(checks.heroPreventedEvent).toEqual({ defaultPrevented: false, returnValue: true });
      expect(checks.pagePreventedEvent).toEqual({ defaultPrevented: true, returnValue: false });
    });

    test('#73: Proxy has no prototype and the same own keys as Chrome', () => {
      expect(checks.proxyHasPrototype).toBe(false);
      expect(checks.proxyOwnKeys.sort()).toEqual(['length', 'name', 'revocable']);
    });

    test('#73: new SharedWorker() without a URL fails as in Chrome', () => {
      expect(checks.emptySharedWorker).toBe(
        "TypeError: Failed to construct 'SharedWorker': 1 argument required, but only 0 present.",
      );
    });

    test("#73: WebAssembly's error classes inherit from Error with Chrome's values", () => {
      expect(checks.webAssemblyErrors.length).toBeGreaterThan(0);
      for (const error of checks.webAssemblyErrors) {
        expect(error).toEqual({
          name: error.name,
          inheritsError: true,
          stackTraceLimit: 10,
          hasPrepareStackTrace: false,
        });
      }
    });

    test('#43: errors thrown through replaced functions show no Hero stack line', () => {
      expect(checks.foreignStackLines).toEqual([]);
    });

    test('#43: no string a page can guess makes Function.prototype.toString return an object', () => {
      expect(checks.toStringWithGuessedKeys).toEqual([
        'function () { [native code] }',
        'function () { [native code] }',
        'function () { [native code] }',
        'function () { [native code] }',
      ]);
    });

    test('#73: RTCPeerConnection diagnostic logging starts and stops', () => {
      expect(['ok', 'not tested']).toContain(checks.stopDiagnosticLogging);
    });
  });
});

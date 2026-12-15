/**
 * Tamper probes: what a page can learn by inspecting the browser's own functions, not their values (#46).
 *
 * The emulator replaces getters and methods (navigator.hardwareConcurrency, WebGL getParameter, ...) with
 * JavaScript and hides the replacements. Detectors don't compare values: they inspect each built-in function
 * for signs of a replacement. These checks follow the ideas of CreepJS's "lies" module (MIT, abrahamjuliot/creepjs),
 * written from scratch here:
 *
 * - toString: Function.prototype.toString shows `function name() { [native code] }`
 * - prototype, ownKeys: a built-in getter or method has no prototype and only `length` and `name`
 * - construct, classExtends: `new` and `class extends` fail with Chrome's own messages
 * - caller, arguments: reading them behaves like on any other built-in
 * - extraFrames: a call on the wrong object fails with no stack frame of a script above the caller
 * - cyclicProto, toStringReceiver: prototype tricks fail with the same errors
 * - toStringFrame: `Object.create(fn).toString()` fails in a frame named `Function.toString` (CreepJS's check that
 *   finds a Proxy: an object whose prototype is a Proxy names it `Object.toString`)
 * - crossRealm: the same getter taken from another frame returns the same value for the same object
 * - ownProperties: navigator, screen and friends carry no own properties
 *
 * Every check compares a function with an untouched built-in of the same kind (a getter with a getter, a method
 * with a method), so the probe needs no list of expected messages per Chrome version. Run it in a browser with no
 * emulator and it must find nothing (tamper.test.ts does that first).
 *
 * The probe is one self-contained function: the test sends its source to a page or a worker.
 */

export interface ITamperFinding {
  // eg "Navigator.prototype.hardwareConcurrency (get)"
  name: string;
  failed: string[];
}

export interface ITamperReport {
  scope: 'page' | 'worker';
  checkedFunctions: number;
  findings: ITamperFinding[];
  // own properties found on objects that have none in Chrome (navigator, screen, ...)
  ownProperties: { [object: string]: string[] };
}

export function tamperProbe(scope: 'page' | 'worker'): ITamperReport {
  const toStringFn = Function.prototype.toString;
  const sourceOf = (fn: any): string => {
    try {
      return toStringFn.call(fn);
    } catch (error) {
      return `threw ${String(error)}`;
    }
  };
  // error text with the function's own source and name replaced, so two functions can be compared
  const describe = (fn: Function, action: () => any): string => {
    let text: string;
    try {
      const value = action();
      text = `returned ${typeof value === 'function' ? 'function' : String(value)}`;
    } catch (error) {
      text = `${(error as Error)?.constructor?.name}: ${(error as Error)?.message}`;
    }
    const source = sourceOf(fn);
    return text.split(source).join('<source>');
  };
  // Stack frames with a script position above the caller. A Web API that throws adds no frame, and a JavaScript
  // built-in adds one without a position (`at Array.forEach (<anonymous>)`), so only a replacement adds one.
  const extraFrames = (fn: Function, thisArg: any): number => {
    function probeCall(): any {
      return fn.call(thisArg);
    }
    try {
      probeCall();
      return 0;
    } catch (error) {
      const lines = String((error as Error)?.stack ?? '').split('\n');
      const callerIndex = lines.findIndex(x => x.includes('probeCall'));
      if (callerIndex < 0) return 0;
      return lines.slice(1, callerIndex).filter(x => /:\d+:\d+\)?$/.test(x)).length;
    }
  };

  // the first stack frame of `Object.create(fn).toString()`, without its position
  const toStringFrame = (fn: Function): string => {
    try {
      Object.create(fn).toString();
      return 'returned';
    } catch (error) {
      const line = String((error as Error)?.stack ?? '').split('\n')[1] ?? '';
      return line.trim().replace(/\s*\(.*\)$/, '');
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  class Unrelated {}
  const signature = (fn: Function, owner: any): { [check: string]: string | number } => {
    const wrongThis = owner && typeof owner === 'object' ? Object.create(owner) : new Unrelated();
    return {
      prototype: String('prototype' in fn),
      ownKeys: Reflect.ownKeys(fn).map(String).join(','),
      construct: describe(fn, () => new (fn as any)()),
      classExtends: describe(fn, () => class extends (fn as any) {}),
      caller: describe(fn, () => (fn as any).caller),
      arguments: describe(fn, () => (fn as any).arguments),
      extraFrames: extraFrames(fn, wrongThis),
      // a frozen function (Chrome's %ThrowTypeError% for caller and arguments) fails for another reason
      cyclicProto: Object.isExtensible(fn)
        ? describe(fn, () => Object.setPrototypeOf(fn, Object.create(fn)))
        : 'not extensible',
      toStringReceiver: describe(fn, () => toStringFn.call(Object.create(fn))),
      toStringFrame: toStringFrame(fn),
    };
  };

  const findings: ITamperFinding[] = [];
  let checkedFunctions = 0;
  const controls: { [kind: string]: { [check: string]: string | number } } = {};
  const navigatorProto = Object.getPrototypeOf(self.navigator);
  const control = (kind: string, fn: Function): void => {
    controls[kind] = signature(fn, navigatorProto);
  };
  // getters, setters and methods that no emulator script touches
  control('get', Object.getOwnPropertyDescriptor(navigatorProto, 'onLine')!.get!);
  control(
    'method',
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(self.performance), 'now')!.value,
  );
  const setterOwner = scope === 'page' ? (self as any).HTMLElement.prototype : null;
  if (setterOwner) control('set', Object.getOwnPropertyDescriptor(setterOwner, 'title')!.set!);

  const check = (name: string, kind: string, fn: Function, owner: any): void => {
    if (typeof fn !== 'function') return;
    checkedFunctions += 1;
    const failed: string[] = [];
    // fn.name, not the property name: aliases like String.prototype.trimLeft keep their target's name (trimStart)
    if (sourceOf(fn) !== `function ${fn.name}() { [native code] }`) failed.push('toString');
    const expected = controls[kind];
    if (expected) {
      const actual = signature(fn, owner);
      for (const key of Object.keys(expected)) {
        if (actual[key] === 'not extensible') continue;
        if (actual[key] !== expected[key]) failed.push(key);
      }
    }
    if (failed.length) findings.push({ name, failed });
  };

  const checkObject = (label: string, owner: any): void => {
    for (const key of Reflect.ownKeys(owner)) {
      if (key === 'constructor' || key === 'prototype' || typeof key === 'symbol') continue;
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(owner, key);
      } catch {
        continue;
      }
      if (!descriptor) continue;
      if (descriptor.get) check(`${label}.${key} (get)`, 'get', descriptor.get, owner);
      if (descriptor.set) check(`${label}.${key} (set)`, 'set', descriptor.set, owner);
      const value = descriptor.value;
      // a method has no prototype; constructors and classes are left out
      if (typeof value === 'function' && !('prototype' in value)) {
        check(`${label}.${key}`, 'method', value, owner);
      }
    }
  };

  const globalNames = Object.getOwnPropertyNames(self);
  for (const name of globalNames) {
    let value: any;
    try {
      value = (self as any)[name];
    } catch {
      continue;
    }
    if (typeof value === 'function' && /^[A-Z]/.test(name) && value.prototype) {
      checkObject(`${name}.prototype`, value.prototype);
      checkObject(name, value);
    } else if (value && typeof value === 'object' && /^[A-Z]/.test(name)) {
      // namespaces: JSON, Math, Reflect, CSS, ...
      checkObject(name, value);
    }
  }
  checkObject('console', console);
  // prototypes that have no global constructor
  const memory = (self.performance as any)?.memory;
  if (memory) checkObject('MemoryInfo.prototype', Object.getPrototypeOf(memory));

  // objects Chrome gives no own properties
  const instances: { [label: string]: any } = {
    navigator: self.navigator,
    'navigator.connection': (self.navigator as any).connection,
    'navigator.storage': (self.navigator as any).storage,
    'navigator.userAgentData': (self.navigator as any).userAgentData,
    performance: self.performance,
  };
  if (scope === 'page') {
    instances.screen = (self as any).screen;
    instances.speechSynthesis = (self as any).speechSynthesis;
    instances['navigator.mediaDevices'] = (self.navigator as any).mediaDevices;
  }
  const ownProperties: ITamperReport['ownProperties'] = {};
  for (const [label, instance] of Object.entries(instances)) {
    if (!instance) continue;
    const keys = Reflect.ownKeys(instance).map(String);
    if (keys.length) ownProperties[label] = keys;
  }

  // the same getter from another frame must return the same value for the same object
  if (scope === 'page') {
    const frame = document.createElement('iframe');
    document.documentElement.appendChild(frame);
    try {
      const other = frame.contentWindow as any;
      for (const [label, instance] of Object.entries(instances)) {
        if (!instance) continue;
        let proto = Object.getPrototypeOf(instance);
        while (proto && proto !== Object.prototype) {
          const protoName = proto.constructor?.name;
          const otherProto = other[protoName]?.prototype;
          if (otherProto) {
            for (const key of Object.getOwnPropertyNames(proto)) {
              const here = Object.getOwnPropertyDescriptor(proto, key)?.get;
              const there = Object.getOwnPropertyDescriptor(otherProto, key)?.get;
              if (!here || !there) continue;
              let a: string;
              let b: string;
              try {
                a = JSON.stringify(here.call(instance));
                b = JSON.stringify(there.call(instance));
              } catch {
                continue;
              }
              if (a !== b) {
                const name = `${protoName}.prototype.${key} (get)`;
                const finding = findings.find(x => x.name === name);
                if (finding) finding.failed.push('crossRealm');
                else findings.push({ name, failed: ['crossRealm'] });
              }
            }
          }
          proto = Object.getPrototypeOf(proto);
        }
      }
    } finally {
      frame.remove();
    }
  }

  findings.sort((a, b) => a.name.localeCompare(b.name));
  return { scope, checkedFunctions, findings, ownProperties };
}

/**
 * The source of a worker that posts its report.
 */
export function tamperProbeWorkerScript(): string {
  return `const tamperProbe = ${tamperProbe.toString()};\npostMessage(tamperProbe('worker'));`;
}

/**
 * An expression that runs the probe in the page, and in a dedicated worker loaded from workerUrl (serving
 * tamperProbeWorkerScript), and resolves to both reports.
 */
export function tamperProbePageScript(workerUrl: string): string {
  return `(async () => {
    const tamperProbe = ${tamperProbe.toString()};
    const page = tamperProbe('page');
    const worker = await new Promise((resolve, reject) => {
      const w = new Worker(${JSON.stringify(workerUrl)});
      w.onmessage = event => resolve(event.data);
      w.onerror = event => reject(new Error(event.message));
    });
    return { page, worker };
  })()`;
}

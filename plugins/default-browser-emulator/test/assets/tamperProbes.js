"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.tamperProbe = tamperProbe;
exports.tamperProbeWorkerScript = tamperProbeWorkerScript;
exports.tamperProbePageScript = tamperProbePageScript;
function tamperProbe(scope) {
    const toStringFn = Function.prototype.toString;
    const sourceOf = (fn) => {
        try {
            return toStringFn.call(fn);
        }
        catch (error) {
            return `threw ${String(error)}`;
        }
    };
    // error text with the function's own source and name replaced, so two functions can be compared
    const describe = (fn, action) => {
        let text;
        try {
            const value = action();
            text = `returned ${typeof value === 'function' ? 'function' : String(value)}`;
        }
        catch (error) {
            text = `${error?.constructor?.name}: ${error?.message}`;
        }
        const source = sourceOf(fn);
        return text.split(source).join('<source>');
    };
    // Stack frames with a script position above the caller. A Web API that throws adds no frame, and a JavaScript
    // built-in adds one without a position (`at Array.forEach (<anonymous>)`), so only a replacement adds one.
    const extraFrames = (fn, thisArg) => {
        function probeCall() {
            return fn.call(thisArg);
        }
        try {
            probeCall();
            return 0;
        }
        catch (error) {
            const lines = String(error?.stack ?? '').split('\n');
            const callerIndex = lines.findIndex(x => x.includes('probeCall'));
            if (callerIndex < 0)
                return 0;
            return lines.slice(1, callerIndex).filter(x => /:\d+:\d+\)?$/.test(x)).length;
        }
    };
    // the first stack frame of `Object.create(fn).toString()`, without its position
    const toStringFrame = (fn) => {
        try {
            Object.create(fn).toString();
            return 'returned';
        }
        catch (error) {
            const line = String(error?.stack ?? '').split('\n')[1] ?? '';
            return line.trim().replace(/\s*\(.*\)$/, '');
        }
    };
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    class Unrelated {
    }
    const signature = (fn, owner) => {
        const wrongThis = owner && typeof owner === 'object' ? Object.create(owner) : new Unrelated();
        return {
            prototype: String('prototype' in fn),
            ownKeys: Reflect.ownKeys(fn).map(String).join(','),
            construct: describe(fn, () => new fn()),
            classExtends: describe(fn, () => class extends fn {
            }),
            caller: describe(fn, () => fn.caller),
            arguments: describe(fn, () => fn.arguments),
            extraFrames: extraFrames(fn, wrongThis),
            // a frozen function (Chrome's %ThrowTypeError% for caller and arguments) fails for another reason
            cyclicProto: Object.isExtensible(fn)
                ? describe(fn, () => Object.setPrototypeOf(fn, Object.create(fn)))
                : 'not extensible',
            toStringReceiver: describe(fn, () => toStringFn.call(Object.create(fn))),
            toStringFrame: toStringFrame(fn),
        };
    };
    const findings = [];
    let checkedFunctions = 0;
    const controls = {};
    const navigatorProto = Object.getPrototypeOf(self.navigator);
    const control = (kind, fn) => {
        controls[kind] = signature(fn, navigatorProto);
    };
    // getters, setters and methods that no emulator script touches
    control('get', Object.getOwnPropertyDescriptor(navigatorProto, 'onLine').get);
    control('method', Object.getOwnPropertyDescriptor(Object.getPrototypeOf(self.performance), 'now').value);
    const setterOwner = scope === 'page' ? self.HTMLElement.prototype : null;
    if (setterOwner)
        control('set', Object.getOwnPropertyDescriptor(setterOwner, 'title').set);
    const check = (name, kind, fn, owner) => {
        if (typeof fn !== 'function')
            return;
        checkedFunctions += 1;
        const failed = [];
        // fn.name, not the property name: aliases like String.prototype.trimLeft keep their target's name (trimStart)
        if (sourceOf(fn) !== `function ${fn.name}() { [native code] }`)
            failed.push('toString');
        const expected = controls[kind];
        if (expected) {
            const actual = signature(fn, owner);
            for (const key of Object.keys(expected)) {
                if (actual[key] === 'not extensible')
                    continue;
                if (actual[key] !== expected[key])
                    failed.push(key);
            }
        }
        if (failed.length)
            findings.push({ name, failed });
    };
    const checkObject = (label, owner) => {
        for (const key of Reflect.ownKeys(owner)) {
            if (key === 'constructor' || key === 'prototype' || typeof key === 'symbol')
                continue;
            let descriptor;
            try {
                descriptor = Object.getOwnPropertyDescriptor(owner, key);
            }
            catch {
                continue;
            }
            if (!descriptor)
                continue;
            if (descriptor.get)
                check(`${label}.${key} (get)`, 'get', descriptor.get, owner);
            if (descriptor.set)
                check(`${label}.${key} (set)`, 'set', descriptor.set, owner);
            const value = descriptor.value;
            // a method has no prototype; constructors and classes are left out
            if (typeof value === 'function' && !('prototype' in value)) {
                check(`${label}.${key}`, 'method', value, owner);
            }
        }
    };
    const globalNames = Object.getOwnPropertyNames(self);
    for (const name of globalNames) {
        let value;
        try {
            value = self[name];
        }
        catch {
            continue;
        }
        if (typeof value === 'function' && /^[A-Z]/.test(name) && value.prototype) {
            checkObject(`${name}.prototype`, value.prototype);
            checkObject(name, value);
        }
        else if (value && typeof value === 'object' && /^[A-Z]/.test(name)) {
            // namespaces: JSON, Math, Reflect, CSS, ...
            checkObject(name, value);
        }
    }
    checkObject('console', console);
    // prototypes that have no global constructor
    const memory = self.performance?.memory;
    if (memory)
        checkObject('MemoryInfo.prototype', Object.getPrototypeOf(memory));
    // objects Chrome gives no own properties
    const instances = {
        navigator: self.navigator,
        'navigator.connection': self.navigator.connection,
        'navigator.storage': self.navigator.storage,
        'navigator.userAgentData': self.navigator.userAgentData,
        performance: self.performance,
    };
    if (scope === 'page') {
        instances.screen = self.screen;
        instances.speechSynthesis = self.speechSynthesis;
        instances['navigator.mediaDevices'] = self.navigator.mediaDevices;
    }
    const ownProperties = {};
    for (const [label, instance] of Object.entries(instances)) {
        if (!instance)
            continue;
        const keys = Reflect.ownKeys(instance).map(String);
        if (keys.length)
            ownProperties[label] = keys;
    }
    // the same getter from another frame must return the same value for the same object
    if (scope === 'page') {
        const frame = document.createElement('iframe');
        document.documentElement.appendChild(frame);
        try {
            const other = frame.contentWindow;
            for (const [label, instance] of Object.entries(instances)) {
                if (!instance)
                    continue;
                let proto = Object.getPrototypeOf(instance);
                while (proto && proto !== Object.prototype) {
                    const protoName = proto.constructor?.name;
                    const otherProto = other[protoName]?.prototype;
                    if (otherProto) {
                        for (const key of Object.getOwnPropertyNames(proto)) {
                            const here = Object.getOwnPropertyDescriptor(proto, key)?.get;
                            const there = Object.getOwnPropertyDescriptor(otherProto, key)?.get;
                            if (!here || !there)
                                continue;
                            let a;
                            let b;
                            try {
                                a = JSON.stringify(here.call(instance));
                                b = JSON.stringify(there.call(instance));
                            }
                            catch {
                                continue;
                            }
                            if (a !== b) {
                                const name = `${protoName}.prototype.${key} (get)`;
                                const finding = findings.find(x => x.name === name);
                                if (finding)
                                    finding.failed.push('crossRealm');
                                else
                                    findings.push({ name, failed: ['crossRealm'] });
                            }
                        }
                    }
                    proto = Object.getPrototypeOf(proto);
                }
            }
        }
        finally {
            frame.remove();
        }
    }
    findings.sort((a, b) => a.name.localeCompare(b.name));
    return { scope, checkedFunctions, findings, ownProperties };
}
/**
 * The source of a worker that posts its report.
 */
function tamperProbeWorkerScript() {
    return `const tamperProbe = ${tamperProbe.toString()};\npostMessage(tamperProbe('worker'));`;
}
/**
 * An expression that runs the probe in the page, and in a dedicated worker loaded from workerUrl (serving
 * tamperProbeWorkerScript), and resolves to both reports.
 */
function tamperProbePageScript(workerUrl) {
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
//# sourceMappingURL=tamperProbes.js.map
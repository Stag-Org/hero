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
    name: string;
    failed: string[];
}
export interface ITamperReport {
    scope: 'page' | 'worker';
    checkedFunctions: number;
    findings: ITamperFinding[];
    ownProperties: {
        [object: string]: string[];
    };
}
export declare function tamperProbe(scope: 'page' | 'worker'): ITamperReport;
/**
 * The source of a worker that posts its report.
 */
export declare function tamperProbeWorkerScript(): string;
/**
 * An expression that runs the probe in the page, and in a dedicated worker loaded from workerUrl (serving
 * tamperProbeWorkerScript), and resolves to both reports.
 */
export declare function tamperProbePageScript(workerUrl: string): string;

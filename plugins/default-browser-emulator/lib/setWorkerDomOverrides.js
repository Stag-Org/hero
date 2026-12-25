"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = setWorkerDomOverrides;
const IBrowserEmulatorConfig_1 = require("../interfaces/IBrowserEmulatorConfig");
const workerPolyfillType = {
    worker: 'dedicated-worker',
    shared_worker: 'shared-worker',
    service_worker: 'service-worker',
};
function setWorkerDomOverrides(domOverrides, data, worker) {
    if (!domOverrides.hasScripts('worker'))
        return Promise.resolve([]);
    const scriptNames = domOverrides.getWorkerOverrides();
    const script = domOverrides.build(worker.type, scriptNames);
    if (script.callbacks.length) {
        throw new Error("Workers can't create callbacks");
    }
    // The worker polyfill waits in the emulator's hidden storage for the moment Chrome has installed all of the worker's
    // globals, just before the worker's script (#305)
    if (scriptNames.includes(IBrowserEmulatorConfig_1.InjectedScript.WORKER_POLYFILL) &&
        data.workerDomPolyfill?.[workerPolyfillType[worker.type]]) {
        worker.evaluateBeforeScriptExecution(`Function.prototype.toString(${JSON.stringify(domOverrides.hiddenKey)})?.runBeforeScriptExecution?.()`);
    }
    return worker.evaluate(script.script, true);
}
//# sourceMappingURL=setWorkerDomOverrides.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const TimeoutError_1 = __importDefault(require("../interfaces/TimeoutError"));
let idCounter = 0;
class Resolvable {
    constructor(timeoutMillis, timeoutMessage) {
        this.id = (idCounter += 1);
        this.isResolved = false;
        // get parent stack
        this.stack = new Error('').stack?.slice(8) ?? '';
        this.promise = new Promise((resolve, reject) => {
            this.resolveFn = resolve;
            this.rejectFn = reject;
        });
        if (timeoutMillis !== undefined && timeoutMillis > 0) {
            this.timeout = setTimeout(this.rejectWithTimeout.bind(this, timeoutMessage), timeoutMillis).unref();
        }
        this.resolve = this.resolve.bind(this);
        this.reject = this.reject.bind(this);
    }
    resolve(value) {
        if (this.isResolved)
            return;
        clearTimeout(this.timeout);
        // resolve() with no value is how a Resolvable<void> resolves.
        this.resolveFn?.(value);
        this.isResolved = true;
        this.clean();
        if (value && (typeof value === 'object' || typeof value === 'function') && 'then' in value) {
            // The promise resolver has already adopted the value. Asking a custom
            // thenable to resolve again can repeat its work or yield a different result.
            void this.promise.then(x => {
                this.resolved = x;
            }, () => undefined);
        }
        else {
            this.resolved = value;
        }
    }
    reject(error, noUnhandledRejections = false) {
        if (this.isResolved)
            return;
        this.isResolved = true;
        if (noUnhandledRejections) {
            this.promise.catch(() => null);
        }
        this.rejectFn?.(error);
        this.clean();
    }
    toJSON() {
        return {
            isResolved: this.isResolved,
            resolved: this.resolved,
        };
    }
    then(onfulfilled, onrejected) {
        return this.promise.then(onfulfilled, onrejected);
    }
    catch(onrejected) {
        return this.promise.catch(onrejected);
    }
    finally(onfinally) {
        return this.promise.finally(onfinally);
    }
    clean() {
        clearTimeout(this.timeout);
        this.resolveFn = null;
        this.rejectFn = null;
    }
    rejectWithTimeout(message) {
        const error = new TimeoutError_1.default(message);
        error.stack = `TimeoutError: ${error.message}\n${this.stack}`;
        this.reject(error, true);
    }
}
exports.default = Resolvable;
//# sourceMappingURL=Resolvable.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const IPendingWaitEvent_1 = require("../interfaces/IPendingWaitEvent");
const errors_1 = require("./errors");
const Resolvable_1 = __importDefault(require("./Resolvable"));
const TypedEventEmitter_1 = __importDefault(require("./TypedEventEmitter"));
const utils_1 = require("./utils");
var getPrototypeOf = Reflect.getPrototypeOf;
class Queue extends TypedEventEmitter_1.default {
    get concurrency() {
        return this.limit;
    }
    set concurrency(value) {
        const increased = value > this.limit;
        this.limit = value;
        if (!increased)
            return;
        while (!this.stopDequeuing && this.queue.length && this.canRunMoreConcurrently()) {
            void this.next().catch(() => null);
        }
    }
    get isActive() {
        return (this.activeCount > 0 || this.queue.length > 0) && !this.stopDequeuing;
    }
    get size() {
        return this.queue.length;
    }
    constructor(stacktraceMarker = 'QUEUE', concurrency, abortSignal) {
        super();
        this.stacktraceMarker = stacktraceMarker;
        this.limit = 1;
        this.idletimeMillis = 500;
        this.idlePromise = (0, utils_1.createPromise)();
        this.activeCount = 0;
        this.abortPromise = new Resolvable_1.default();
        this.stopDequeuing = false;
        this.queue = [];
        if (concurrency)
            this.concurrency = concurrency;
        void this.idlePromise.then(() => this.emit('idle'));
        if (abortSignal) {
            const abort = () => this.stop(new errors_1.CodeError('Query aborted', 'ERR_QUERY_ABORTED'));
            if (abortSignal.aborted)
                abort();
            else
                abortSignal.addEventListener('abort', abort, { once: true });
        }
    }
    run(cb, options) {
        if (this.stopDequeuing) {
            return Promise.reject(this.abortPromise.resolved ?? new IPendingWaitEvent_1.CanceledPromiseError('Canceling Queue Item'));
        }
        const priority = BigInt(options?.priority ?? 0);
        const promise = (0, utils_1.createPromise)(options?.timeoutMillis);
        const entry = {
            promise,
            cb,
            priority,
            startStack: new Error('').stack?.slice(8) ?? '', // "Error: \n" is 8 chars
        };
        if (!this.queue.length || this.queue[this.queue.length - 1].priority >= priority) {
            this.queue.push(entry);
        }
        else {
            const index = this.getInsertionIndex(priority);
            this.queue.splice(index, 0, entry);
        }
        this.next().catch(() => null);
        return promise.promise;
    }
    reset() {
        this.stop();
        this.abortPromise = new Resolvable_1.default();
        this.stopDequeuing = false;
    }
    willStop() {
        this.stopDequeuing = true;
    }
    stop(error) {
        const canceledError = error ?? new IPendingWaitEvent_1.CanceledPromiseError('Canceling Queue Item');
        this.stopDequeuing = true;
        clearTimeout(this.idleTimout);
        this.abortPromise.resolve(canceledError);
        while (this.queue.length) {
            const next = this.queue.shift();
            if (!next)
                continue;
            // catch unhandled rejections here
            next.promise.promise.catch(() => null);
            this.reject(next, canceledError);
        }
        if (!this.activeCount)
            this.idlePromise.resolve();
        this.emit('stopped', { error });
    }
    canRunMoreConcurrently() {
        return this.activeCount < this.concurrency;
    }
    async *toGenerator(events) {
        let resolvable = new Resolvable_1.default();
        let running = true;
        const results = [];
        let failure;
        const complete = (result) => {
            results.push(result);
            resolvable.resolve();
        };
        const finish = () => {
            running = false;
            resolvable.resolve();
        };
        const fail = (error) => {
            if (!running)
                return;
            failure = error;
            cancel();
        };
        const stopped = (state) => {
            failure ??= state?.error;
            finish();
        };
        const cancel = () => {
            if (!running)
                return;
            finish();
            results.length = 0;
            this.stop();
        };
        this.on('run-completed', complete);
        this.on('run-error', fail);
        this.on('idle', finish);
        this.on('stopped', stopped);
        events?.on('cleanup', cancel);
        try {
            while (running || results.length) {
                if (!results.length) {
                    await resolvable.promise;
                    resolvable = new Resolvable_1.default();
                }
                while (results.length) {
                    const result = results.shift();
                    if (result != null)
                        yield result;
                }
            }
            // stop() also wakes the iterator. Keep the error even when paused at yield.
            if (failure)
                throw failure;
        }
        finally {
            this.off('run-completed', complete);
            this.off('run-error', fail);
            this.off('idle', finish);
            this.off('stopped', stopped);
            events?.off('cleanup', cancel);
            cancel();
        }
    }
    async next() {
        clearTimeout(this.idleTimout);
        if (!this.canRunMoreConcurrently())
            return;
        if (this.stopDequeuing) {
            if (!this.activeCount && !this.queue.length)
                this.idlePromise.resolve();
            return;
        }
        let next = this.queue.shift();
        // an entry that settled while it waited (its timeout expired) has no caller left: don't run it
        while (next?.promise.isResolved)
            next = this.queue.shift();
        if (!next) {
            if (this.activeCount === 0) {
                this.idleTimout = setTimeout(() => this.idlePromise.resolve(), this.idletimeMillis).unref();
            }
            return;
        }
        if (this.activeCount === 0 && this.idlePromise.isResolved) {
            const newPromise = (0, utils_1.createPromise)();
            this.idlePromise?.resolve(newPromise.promise);
            this.idlePromise = newPromise;
            void newPromise.then(() => this.emit('idle'));
        }
        this.activeCount += 1;
        try {
            const abort = this.abortPromise;
            const res = await Promise.race([next.cb(), abort.promise]);
            if (abort.isResolved) {
                return this.reject(next, await abort.promise);
            }
            next.promise.resolve(res);
            this.emit('run-completed', res);
        }
        catch (error) {
            const reason = error instanceof Error ? error : new Error(String(error));
            this.reject(next, reason);
            this.emit('run-error', reason);
        }
        finally {
            this.activeCount -= 1;
            process.nextTick(() => this.next().catch(() => null));
        }
    }
    reject(entry, sourceError) {
        const error = Object.create(getPrototypeOf(sourceError));
        error.message = sourceError.message;
        Object.assign(error, sourceError);
        const marker = `------${this.stacktraceMarker}`.padEnd(50, '-');
        error.stack = `${sourceError.stack}\n${marker}\n  ${entry.startStack}`;
        entry.promise.reject(error);
    }
    getInsertionIndex(priority) {
        for (let i = this.queue.length - 1; i >= 0; i -= 1) {
            const entry = this.queue[i];
            if (entry.priority >= priority)
                return i + 1;
        }
        // splice() treated the old implicit undefined as 0: keep inserting at the front.
        return 0;
    }
}
exports.default = Queue;
//# sourceMappingURL=Queue.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const DisconnectedError_1 = __importDefault(require("@stag-org/net/errors/DisconnectedError"));
const { log } = (0, Logger_1.default)(module);
// a listener is identified by the function object itself: two bound functions or two closures
// share their source text, so the text can't tell them apart (#208)
let listenerIdentityCounter = 0;
const listenerIdentities = new WeakMap();
function getListenerIdentity(listenerFn) {
    let identity = listenerIdentities.get(listenerFn);
    if (identity === undefined) {
        listenerIdentityCounter += 1;
        identity = listenerIdentityCounter;
        listenerIdentities.set(listenerFn, identity);
    }
    return identity;
}
class CoreEventHeap {
    constructor(meta, connection, commandCounter, callsiteLocator) {
        this.listenerFnById = new Map();
        this.listenerIdByHandle = new Map();
        this.eventInterceptors = new Map();
        this.pendingByHandle = new Map();
        this.pendingDispatch = new Map();
        this.pendingRegistrations = Promise.resolve();
        this.meta = meta;
        this.connection = connection;
        this.commandCounter = commandCounter;
        this.callsiteLocator = callsiteLocator;
    }
    hasEventInterceptors(type) {
        return this.eventInterceptors.has(type);
    }
    registerEventInterceptors(interceptors) {
        for (const [type, interceptor] of Object.entries(interceptors)) {
            const events = this.eventInterceptors.get(type) ?? [];
            events.push(interceptor);
            this.eventInterceptors.set(type, events);
        }
    }
    async addListener(jsPath, type, listenerFn, options, extras) {
        const handle = this.generateListenerHandle(jsPath, type, listenerFn);
        if (this.listenerIdByHandle.has(handle))
            return;
        const pending = this.pendingByHandle.get(handle);
        if (pending)
            return pending;
        extras ??= {};
        extras.callsite ??= this.callsiteLocator.getCurrent();
        const subscriptionPromise = this.connection.sendRequest({
            commandId: this.commandCounter.nextCommandId,
            meta: this.meta,
            startTime: Date.now(),
            command: 'Events.addEventListener',
            args: [jsPath, type, options],
            ...extras,
        });
        const registered = new Resolvable_1.default();
        this.pendingRegistrations = this.pendingRegistrations.then(() => registered.promise);
        let registration;
        registration = (async () => {
            const response = await subscriptionPromise;
            if (!response)
                throw new DisconnectedError_1.default(this.connection.transport?.host);
            const { listenerId } = response;
            const wrapped = this.wrapHandler(type, listenerFn);
            this.listenerFnById.set(listenerId, wrapped);
            if (this.pendingByHandle.get(handle) !== registration) {
                this.listenerFnById.delete(listenerId);
                this.unsubscribe(listenerId, options, {});
                return;
            }
            this.listenerIdByHandle.set(handle, listenerId);
        })();
        this.pendingByHandle.set(handle, registration);
        try {
            await registration;
        }
        finally {
            if (this.pendingByHandle.get(handle) === registration)
                this.pendingByHandle.delete(handle);
            registered.resolve();
        }
    }
    removeListener(jsPath, type, listenerFn, options, extras) {
        const handle = this.generateListenerHandle(jsPath, type, listenerFn);
        this.pendingByHandle.delete(handle);
        const listenerId = this.listenerIdByHandle.get(handle);
        if (!listenerId)
            return;
        this.listenerFnById.delete(listenerId);
        this.listenerIdByHandle.delete(handle);
        this.unsubscribe(listenerId, options, extras ?? {});
    }
    unsubscribe(listenerId, options, extras) {
        extras.callsite ??= this.callsiteLocator.getCurrent();
        this.connection
            .sendRequest({
            commandId: this.commandCounter.nextCommandId,
            meta: this.meta,
            startTime: Date.now(),
            command: 'Events.removeEventListener',
            args: [listenerId, options],
            ...extras,
        })
            .catch(error => {
            if (error instanceof DisconnectedError_1.default)
                return;
            log.warn('removeEventListener Error: ', { error, sessionId: this.meta.sessionId });
        });
    }
    incomingEvent(meta, listenerId, eventArgs) {
        // an event without a listener id has no listener to call
        if (!listenerId)
            return;
        const pending = this.pendingDispatch.get(listenerId) ??
            (this.listenerFnById.has(listenerId) ? Promise.resolve() : this.pendingRegistrations);
        // Order callback invocation without waiting on user promises (callbacks
        // can themselves wait for the next event).
        const report = (error) => void log.error('incomingEvent Error: ', { error, sessionId: this.meta.sessionId });
        const dispatch = pending
            .then(() => {
            const listener = this.listenerFnById.get(listenerId);
            if (listener)
                void Promise.resolve(listener(...eventArgs)).catch(report);
        })
            .catch(report);
        this.pendingDispatch.set(listenerId, dispatch);
        void dispatch.then(() => {
            if (this.pendingDispatch.get(listenerId) === dispatch)
                this.pendingDispatch.delete(listenerId);
        });
    }
    generateListenerHandle(jsPath, type, listenerFn) {
        const parts = [jsPath ? JSON.stringify(jsPath) : 'BASE'];
        parts.push(type);
        parts.push(String(getListenerIdentity(listenerFn)));
        return parts.join(':');
    }
    wrapHandler(type, listenerFn) {
        const interceptorFns = this.eventInterceptors.get(type);
        if (!interceptorFns)
            return listenerFn;
        return (...args) => {
            let processedArgs = args;
            for (const fn of interceptorFns) {
                let result = fn(...processedArgs);
                if (!Array.isArray(result))
                    result = [result];
                processedArgs = result;
            }
            return listenerFn(...processedArgs);
        };
    }
}
exports.default = CoreEventHeap;
//# sourceMappingURL=CoreEventHeap.js.map
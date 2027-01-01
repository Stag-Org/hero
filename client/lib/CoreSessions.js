"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const Queue_1 = __importDefault(require("@stag-org/commons/lib/Queue"));
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const CoreSession_1 = __importDefault(require("./CoreSession"));
class CoreSessions {
    set concurrency(value) {
        this.queue.concurrency = value;
    }
    constructor(connection, concurrency, sessionTimeoutMillis) {
        this.connection = connection;
        this.sessionsById = new Map();
        this.queue = new Queue_1.default('AGENT QUEUE');
        this.queue.concurrency = concurrency ?? 10;
        this.sessionTimeoutMillis = sessionTimeoutMillis;
    }
    create(options, callsiteLocator, signal) {
        const sessionResolvable = new Resolvable_1.default();
        const cancel = (error) => {
            signal?.removeEventListener('abort', onAbort);
            if (sessionResolvable.resolved)
                sessionResolvable.resolved.terminate(error, true);
            else
                sessionResolvable.reject(error);
        };
        const onAbort = () => cancel(signal?.reason);
        if (signal?.aborted)
            return Promise.reject(signal.reason);
        signal?.addEventListener('abort', onAbort, { once: true });
        void this.queue
            .run(async () => {
            if (sessionResolvable.isResolved)
                return;
            const sessionMeta = await this.connection.commandQueue.run('Core.createSession', options);
            const coreSession = new CoreSession_1.default(sessionMeta, this.connection, options, callsiteLocator);
            if (sessionResolvable.isResolved) {
                // the caller gave up while Core created the session: nobody owns it, so close it
                await coreSession.close(true).catch(() => null);
                return;
            }
            const id = coreSession.sessionId;
            this.sessionsById.set(id, coreSession);
            coreSession.once('close', () => {
                signal?.removeEventListener('abort', onAbort);
                this.sessionsById.delete(id);
            });
            sessionResolvable.resolve(coreSession);
            // wait for close before "releasing" this slot
            await new Promise(resolve => coreSession.once('close', resolve));
        }, { timeoutMillis: this.sessionTimeoutMillis })
            .catch(cancel);
        return sessionResolvable.promise;
    }
    get size() {
        return this.sessionsById.size;
    }
    hasAvailability() {
        return this.queue.canRunMoreConcurrently();
    }
    get(sessionId) {
        return this.sessionsById.get(sessionId);
    }
    willStop() {
        this.queue.willStop();
    }
    stop(closeError) {
        const hasSessions = this.sessionsById.size > 0;
        this.queue.stop(closeError);
        for (const session of this.sessionsById.values()) {
            session.terminate(closeError, false);
        }
        return hasSessions;
    }
}
exports.default = CoreSessions;
//# sourceMappingURL=CoreSessions.js.map
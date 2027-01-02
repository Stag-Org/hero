"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const async_hooks_1 = require("async_hooks");
const SourceLoader_1 = __importDefault(require("@stag-org/commons/lib/SourceLoader"));
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const Queue_1 = __importDefault(require("@stag-org/commons/lib/Queue"));
const DisconnectedError_1 = __importDefault(require("@stag-org/net/errors/DisconnectedError"));
const SetupAwaitedHandler_1 = require("./SetupAwaitedHandler");
const { log } = (0, Logger_1.default)(module);
/**
 * The command interceptor of the code running inside intercept(): commands from that code (and
 * anything it awaits) are intercepted, while commands the script sends meanwhile from elsewhere
 * go to Core as usual (#210).
 */
const interceptContext = new async_hooks_1.AsyncLocalStorage();
// Only commands issued by the active recovery handler may run while its
// parent owns the serial queue. Tab and frame queues share this scope.
const recoveryContext = new async_hooks_1.AsyncLocalStorage();
class CoreCommandQueue {
    // undefined for the connection's own queue, which has no command counter
    get lastCommandId() {
        return this.commandCounter?.lastCommandId;
    }
    get lastCommand() {
        return this.internalState.lastCommand;
    }
    get commandMetadata() {
        return this.internalState.commandMetadata;
    }
    get retryingCommand() {
        return this.internalState.retryingCommand;
    }
    set retryingCommand(commandMeta) {
        this.internalState.retryingCommand = commandMeta;
    }
    get nextCommandId() {
        return this.commandCounter?.nextCommandId;
    }
    recordFailure(error, command) {
        if (error instanceof Error)
            CoreCommandQueue.failures.set(error, command);
    }
    failedCommandFor(error) {
        return CoreCommandQueue.failures.get(error);
    }
    get shouldRetryCommands() {
        return this.internalState.shouldRetryCommands;
    }
    set shouldRetryCommands(shouldRetry) {
        this.internalState.shouldRetryCommands = shouldRetry;
    }
    get internalQueue() {
        return this.internalState.queue;
    }
    constructor(meta, connection, commandCounter, callsiteLocator, internalState) {
        this.sessionMarker = '';
        this.flushes = [];
        this.connection = connection;
        this.callsiteLocator = callsiteLocator;
        if (meta) {
            const markers = [
                ''.padEnd(50, '-'),
                `------${meta.sessionName ?? ''}`.padEnd(50, '-'),
                `------${meta.sessionId ?? ''}`.padEnd(50, '-'),
                ''.padEnd(50, '-'),
            ].join('\n');
            this.sessionMarker = `\n\n${markers}`;
            this.meta = { sessionId: meta.sessionId, tabId: meta.tabId, frameId: meta.frameId };
        }
        this.commandCounter = commandCounter;
        this.internalState = internalState ?? {
            queue: new Queue_1.default('CORE COMMANDS', 1),
            generation: 0,
            commandsToRecord: [],
            commandRetryHandlerFns: [],
            isCheckingForRetry: false,
            shouldRetryCommands: true,
        };
    }
    setCommandMetadata(metadata) {
        this.internalState.commandMetadata ??= {};
        Object.assign(this.internalState.commandMetadata, metadata);
    }
    registerCommandRetryHandlerFn(handlerFn) {
        this.internalState.commandRetryHandlerFns.push(handlerFn);
    }
    async intercept(interceptCommandFn, runCommandsToInterceptFn) {
        this.internalState.interceptQueue ??= new Queue_1.default();
        return await this.internalState.interceptQueue.run(() => interceptContext.run({ internalState: this.internalState, fn: interceptCommandFn }, runCommandsToInterceptFn));
    }
    record(command) {
        this.internalState.commandsToRecord.push({
            ...command,
            startTime: Date.now(),
        });
        if (this.internalState.commandsToRecord.length > 1000) {
            this.flushInBackground();
        }
        else if (!this.flushOnTimeout) {
            this.flushOnTimeout = setTimeout(() => this.flushInBackground(), 1e3).unref();
        }
    }
    flushInBackground() {
        void this.flush().catch(error => {
            log.warn('Output flush failed', { error, sessionId: this.meta?.sessionId ?? null });
        });
    }
    async flush() {
        clearTimeout(this.flushOnTimeout);
        this.flushOnTimeout = undefined;
        if (!this.internalState.commandsToRecord.length) {
            await Promise.all(this.flushes);
            return;
        }
        const recordCommands = [...this.internalState.commandsToRecord];
        this.internalState.commandsToRecord.length = 0;
        const flush = this.connection.sendRequest({
            meta: this.meta,
            command: 'Session.flush',
            commandId: this.nextCommandId,
            startTime: Date.now(),
            args: [],
            recordCommands,
        });
        // Each request owns its cleanup, even if another request rejects first.
        const tracked = flush.finally(() => {
            const idx = this.flushes.indexOf(tracked);
            if (idx >= 0)
                void this.flushes.splice(idx, 1);
        });
        this.flushes.push(tracked);
        await Promise.all(this.flushes);
    }
    async runOutOfBand(command, ...args) {
        const commandId = this.nextCommandId;
        this.commandCounter?.emitter.emit('command', command, commandId, args);
        return await this.sendRequest({
            command,
            args,
            commandId,
            startTime: Date.now(),
            callsite: this.callsiteLocator.getCurrent(),
            ...(this.internalState.commandMetadata ?? {}),
        });
    }
    run(command, ...args) {
        clearTimeout(this.flushOnTimeout);
        this.flushOnTimeout = undefined;
        if (this.connection.disconnectAction) {
            throw new DisconnectedError_1.default(this.connection.transport.host);
        }
        if (this.internalState.stoppedError)
            return Promise.reject(this.internalState.stoppedError);
        for (const arg of args) {
            if (Array.isArray(arg)) {
                (0, SetupAwaitedHandler_1.convertJsPathArgs)(arg);
            }
        }
        const intercept = interceptContext.getStore();
        if (intercept && intercept.internalState === this.internalState) {
            // intercepting is only done on tab and frame queues, which have a meta
            const result = intercept.fn(this.meta, command, ...args);
            if (result && result instanceof Error) {
                result.stack += `${this.sessionMarker}`;
                throw result;
            }
            return Promise.resolve(result);
        }
        const callsite = this.callsiteLocator.getCurrent();
        const commandId = this.nextCommandId;
        const commandPayload = {
            command,
            args,
            startTime: Date.now(),
            commandId,
            callsite,
            ...(this.internalState.commandMetadata ?? {}),
        };
        const state = this.internalState;
        const generation = state.generation;
        const recovery = state.recoveryQueue;
        const queue = recovery && recoveryContext.getStore() === recovery ? recovery : this.internalQueue;
        return queue
            .run(async () => {
            const recordCommands = [...this.internalState.commandsToRecord];
            this.internalState.commandsToRecord.length = 0;
            this.internalState.lastCommand = {
                meta: this.meta,
                ...commandPayload,
            };
            this.commandCounter?.emitter.emit('command', command, commandId, args);
            try {
                return await this.sendRequest({ ...commandPayload, recordCommands });
            }
            catch (error) {
                if (state.stoppedError ||
                    queue !== this.internalQueue ||
                    generation !== state.generation ||
                    error instanceof DisconnectedError_1.default)
                    throw error;
                state.retryingCommand = commandPayload;
                const nested = new Queue_1.default('RECOVERY COMMANDS');
                state.recoveryQueue = nested;
                try {
                    return await recoveryContext.run(nested, () => this.tryRetryCommand(error, commandPayload));
                }
                finally {
                    if (state.recoveryQueue === nested)
                        state.recoveryQueue = undefined;
                }
            }
        })
            .catch(error => {
            this.recordFailure(error, commandPayload);
            this.decorateErrorStack(error, callsite);
            this.commandCounter?.emitter.emit('command-error', command, error);
            throw error;
        });
    }
    reset() {
        this.internalState.generation += 1;
        this.internalState.recoveryQueue?.stop();
        this.internalState.recoveryQueue = undefined;
        this.internalState.stoppedError = undefined;
        this.internalQueue.reset();
    }
    willStop() {
        this.internalQueue.willStop();
    }
    stop(cancelError) {
        this.internalState.stoppedError = cancelError;
        clearTimeout(this.flushOnTimeout);
        this.internalState.generation += 1;
        this.internalState.recoveryQueue?.stop(cancelError);
        this.internalState.recoveryQueue = undefined;
        this.internalQueue.stop(cancelError);
    }
    createSharedQueue(meta) {
        return new CoreCommandQueue(meta, this.connection, this.commandCounter, this.callsiteLocator, this.internalState);
    }
    appendTrace(error, startingTrace) {
        const marker = this.sessionMarker;
        const sessionLineDivider = (error.stack ?? '').split(marker);
        if (sessionLineDivider.length > 1) {
            error.stack = `${sessionLineDivider[0].trimEnd()}\n${startingTrace}${marker}`;
        }
        else {
            error.stack += `\n${startingTrace}`;
        }
    }
    decorateErrorStack(error, callsite) {
        error.stack ??= '';
        if (!error.stack.includes(this.sessionMarker)) {
            error.stack += `${this.sessionMarker}`;
        }
        callsite ??= this.callsiteLocator.getCurrent();
        if (callsite?.length) {
            if (error.stack.includes(`\n\n  --->  `))
                return;
            const sourceLine = callsite[0] && { ...callsite[0] };
            const codeLines = [];
            if (sourceLine) {
                try {
                    for (let i = 0; i <= 5; i += 1) {
                        const code = SourceLoader_1.default.getSource(sourceLine)?.code?.trim();
                        if (!code)
                            break;
                        codeLines.push(code);
                        if (code.includes(';'))
                            break;
                        sourceLine.line += 1;
                        sourceLine.column = 1;
                    }
                }
                catch (_) {
                    // drown if we can't read the source code
                }
            }
            if (codeLines.length) {
                const code = codeLines.join('\n        ');
                if (code && !error.stack.includes(code)) {
                    error.stack = `\n\n  --->  ${code}\n\n\n${error.stack}`;
                }
            }
        }
    }
    async sendRequest(payload) {
        if (this.connection.disconnectAction) {
            throw new DisconnectedError_1.default(this.connection.transport.host);
        }
        if (this.internalState.stoppedError && payload.command !== 'Session.close')
            throw this.internalState.stoppedError;
        return await this.connection.sendRequest({
            meta: this.meta,
            ...payload,
        });
    }
    async tryRetryCommand(error, retryingCommand) {
        // don't retry within an existing "retry" run
        if (this.internalState.isCheckingForRetry || !this.shouldRetryCommands)
            throw error;
        const generation = this.internalState.generation;
        let lastError = error;
        for (let retryNumber = 1; retryNumber < CoreCommandQueue.maxCommandRetries; retryNumber += 1) {
            const shouldRetry = await this.shouldRetryCommand(retryingCommand, lastError);
            if (this.internalState.generation !== generation || !shouldRetry || !retryingCommand?.command)
                break;
            try {
                return await this.sendRequest({
                    ...retryingCommand,
                    command: retryingCommand.command,
                    retryNumber,
                });
            }
            catch (nestedError) {
                lastError = nestedError;
            }
        }
        throw lastError;
    }
    async shouldRetryCommand(command, error) {
        for (const handler of this.internalState.commandRetryHandlerFns) {
            this.internalState.isCheckingForRetry = true;
            try {
                if (await handler(command, error)) {
                    return true;
                }
            }
            finally {
                this.internalState.isCheckingForRetry = false;
            }
        }
        return false;
    }
}
CoreCommandQueue.maxCommandRetries = 3;
CoreCommandQueue.failures = new WeakMap();
exports.default = CoreCommandQueue;
//# sourceMappingURL=CoreCommandQueue.js.map
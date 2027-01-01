"use strict";
var __classPrivateFieldSet = (this && this.__classPrivateFieldSet) || function (receiver, state, value, kind, f) {
    if (kind === "m") throw new TypeError("Private method is not writable");
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
    return (kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value)), value;
};
var __classPrivateFieldGet = (this && this.__classPrivateFieldGet) || function (receiver, state, kind, f) {
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a getter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot read private member from an object whose class did not declare it");
    return kind === "m" ? f : kind === "a" ? f.call(receiver) : f ? f.value : state.get(receiver);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var _DomStateHandler_coreTab, _DomStateHandler_callsite, _DomStateHandler_jsPath, _DomStateHandler_listener, _DomStateHandler_frameIds, _DomStateHandler_idBySerializedCommand, _DomStateHandler_rawCommandsById, _DomStateHandler_waitingForResult, _DomStateHandler_commandIdCounter, _DomStateHandler_onMatchFn, _DomStateHandler_revision, _DomStateHandler_onlyRunCallbackOnMatch, _DomStateHandler_retryNumber, _DomStateHandler_flowCommandId, _DomStateHandler_flowHandlerId;
Object.defineProperty(exports, "__esModule", { value: true });
const utils_1 = require("@stag-org/commons/lib/utils");
const TypeSerializer_1 = __importDefault(require("@stag-org/commons/lib/TypeSerializer"));
const Timer_1 = __importDefault(require("@stag-org/commons/lib/Timer"));
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const DisconnectedError_1 = __importDefault(require("@stag-org/net/errors/DisconnectedError"));
let counter = 0;
const frameLookup = 'FrameEnvironment.getChildFrameEnvironment';
const NullPropertyAccessRegex = /Cannot read property '.+' of (?:null|undefined)/;
const NullPropertyAccessRegexNode16 = /Cannot read properties of (?:null|undefined) \(reading '.+'\)/;
class DomStateHandler {
    constructor(domState, name, coreTab, callsitePath, scope) {
        this.domState = domState;
        this.name = name;
        _DomStateHandler_coreTab.set(this, void 0);
        _DomStateHandler_callsite.set(this, void 0);
        _DomStateHandler_jsPath.set(this, void 0);
        _DomStateHandler_listener.set(this, void 0);
        _DomStateHandler_frameIds.set(this, new Map());
        _DomStateHandler_idBySerializedCommand.set(this, new Map());
        _DomStateHandler_rawCommandsById.set(this, {});
        _DomStateHandler_waitingForResult.set(this, null);
        _DomStateHandler_commandIdCounter.set(this, 0);
        // set by register() before the state listener can fire
        _DomStateHandler_onMatchFn.set(this, void 0);
        _DomStateHandler_revision.set(this, 0);
        _DomStateHandler_onlyRunCallbackOnMatch.set(this, false);
        _DomStateHandler_retryNumber.set(this, 0);
        _DomStateHandler_flowCommandId.set(this, void 0);
        _DomStateHandler_flowHandlerId.set(this, void 0);
        __classPrivateFieldSet(this, _DomStateHandler_coreTab, coreTab, "f");
        __classPrivateFieldSet(this, _DomStateHandler_callsite, callsitePath, "f");
        (0, utils_1.bindFunctions)(this);
        if (scope?.flowCommand) {
            __classPrivateFieldSet(this, _DomStateHandler_flowCommandId, scope.flowCommand.id, "f");
            __classPrivateFieldSet(this, _DomStateHandler_retryNumber, scope.flowCommand.retryNumber ?? 0, "f");
        }
        __classPrivateFieldSet(this, _DomStateHandler_flowHandlerId, scope?.flowHandlerId, "f");
    }
    async cancel(cancelPromise) {
        __classPrivateFieldGet(this, _DomStateHandler_waitingForResult, "f")?.reject(cancelPromise);
        await this.clear(false, cancelPromise);
    }
    async register(onMatchFn, onlyRunCallbackOnMatch = false) {
        var _a;
        // first do a dry run of the assertions to gather all our raw commands to subscribe to
        __classPrivateFieldSet(this, _DomStateHandler_onlyRunCallbackOnMatch, onlyRunCallbackOnMatch, "f");
        __classPrivateFieldSet(this, _DomStateHandler_onMatchFn, onMatchFn, "f");
        const revision = __classPrivateFieldSet(this, _DomStateHandler_revision, (_a = __classPrivateFieldGet(this, _DomStateHandler_revision, "f"), ++_a), "f");
        await this.collectAssertionCommands();
        if (revision === __classPrivateFieldGet(this, _DomStateHandler_revision, "f"))
            await this.subscribe();
    }
    async subscribe() {
        var _a;
        const revision = __classPrivateFieldSet(this, _DomStateHandler_revision, (_a = __classPrivateFieldGet(this, _DomStateHandler_revision, "f"), ++_a), "f");
        __classPrivateFieldSet(this, _DomStateHandler_jsPath, ['dom-state', (counter += 1)], "f");
        __classPrivateFieldSet(this, _DomStateHandler_listener, results => this.onStateChanged(results, revision), "f");
        const listenArgs = {
            commands: __classPrivateFieldGet(this, _DomStateHandler_rawCommandsById, "f"),
            callsite: JSON.stringify(__classPrivateFieldGet(this, _DomStateHandler_callsite, "f")),
            name: this.name,
            url: this.domState.url,
        };
        try {
            await __classPrivateFieldGet(this, _DomStateHandler_coreTab, "f").addEventListener(__classPrivateFieldGet(this, _DomStateHandler_jsPath, "f"), 'dom-state', __classPrivateFieldGet(this, _DomStateHandler_listener, "f"), listenArgs, {
                retryNumber: __classPrivateFieldGet(this, _DomStateHandler_retryNumber, "f"),
                callsite: __classPrivateFieldGet(this, _DomStateHandler_callsite, "f"),
                flowCommandId: __classPrivateFieldGet(this, _DomStateHandler_flowCommandId, "f"),
                activeFlowHandlerId: __classPrivateFieldGet(this, _DomStateHandler_flowHandlerId, "f"),
            });
        }
        catch (error) {
            if (revision === __classPrivateFieldGet(this, _DomStateHandler_revision, "f"))
                __classPrivateFieldSet(this, _DomStateHandler_listener, undefined, "f");
            throw error;
        }
    }
    async clear(result, error) {
        __classPrivateFieldSet(this, _DomStateHandler_revision, __classPrivateFieldGet(this, _DomStateHandler_revision, "f") + 1, "f");
        const listener = __classPrivateFieldGet(this, _DomStateHandler_listener, "f");
        if (!listener)
            return;
        __classPrivateFieldSet(this, _DomStateHandler_listener, undefined, "f");
        await __classPrivateFieldGet(this, _DomStateHandler_coreTab, "f").removeEventListener(__classPrivateFieldGet(this, _DomStateHandler_jsPath, "f"), 'dom-state', listener, {
            didMatch: result,
            error,
        }, {
            retryNumber: __classPrivateFieldGet(this, _DomStateHandler_retryNumber, "f"),
            callsite: __classPrivateFieldGet(this, _DomStateHandler_callsite, "f"),
            flowCommandId: __classPrivateFieldGet(this, _DomStateHandler_flowCommandId, "f"),
            activeFlowHandlerId: __classPrivateFieldGet(this, _DomStateHandler_flowHandlerId, "f"),
        });
    }
    async check(isRetry = false) {
        if (isRetry)
            __classPrivateFieldSet(this, _DomStateHandler_retryNumber, __classPrivateFieldGet(this, _DomStateHandler_retryNumber, "f") + 1, "f");
        return await this.waitFor(30e3, true);
    }
    /** Resolves false when core disconnects while waiting. */
    async waitFor(timeoutMs = 30e3, once = false) {
        const timer = new Timer_1.default(timeoutMs ?? 30e3);
        let waitError;
        let success;
        let removeDisconnect;
        try {
            const waitingForResult = new Resolvable_1.default();
            __classPrivateFieldSet(this, _DomStateHandler_waitingForResult, waitingForResult, "f");
            await this.register((error, result) => {
                if (error)
                    waitingForResult.reject(error);
                else if (result || once)
                    waitingForResult.resolve(!!result);
            });
            removeDisconnect = __classPrivateFieldGet(this, _DomStateHandler_coreTab, "f").onDisconnect(() => waitingForResult.reject(new DisconnectedError_1.default(), true));
            success = await timer.waitForPromise(waitingForResult.promise, 'Timeout waiting for DomState');
            return success;
        }
        catch (error) {
            timer.clear();
            if (!once || !(error instanceof DisconnectedError_1.default)) {
                waitError = error;
                throw error;
            }
            return false;
        }
        finally {
            removeDisconnect?.();
            timer.clear();
            __classPrivateFieldSet(this, _DomStateHandler_waitingForResult, null, "f");
            await this.clear(success, waitError);
        }
    }
    async onStateChanged(stateResult, revision) {
        if (revision !== __classPrivateFieldGet(this, _DomStateHandler_revision, "f"))
            return;
        let didResolve;
        let error;
        try {
            // A child document's commands only become known once Core has returned
            // the frame identity. Rebuild on each change, dropping detached frames.
            for (const [id, frameId] of __classPrivateFieldGet(this, _DomStateHandler_frameIds, "f")) {
                const frame = stateResult[id];
                if (frame instanceof Error)
                    throw frame;
                if (frame?.id === frameId)
                    continue;
                await this.clear(undefined);
                if (__classPrivateFieldGet(this, _DomStateHandler_revision, "f") !== revision + 1)
                    return;
                await this.collectAssertionCommands(stateResult);
                if (__classPrivateFieldGet(this, _DomStateHandler_revision, "f") === revision + 1)
                    await this.subscribe();
                return;
            }
            // intercept commands with "pushed" state when commands "run"
            didResolve = await __classPrivateFieldGet(this, _DomStateHandler_coreTab, "f").commandQueue.intercept((meta, command, ...args) => {
                const id = __classPrivateFieldGet(this, _DomStateHandler_idBySerializedCommand, "f").get(this.getCommandKey(meta.frameId, command, args));
                return id ? stateResult[id] : undefined;
            }, async () => {
                const filter = this.domState.url;
                if (filter !== undefined) {
                    const url = await __classPrivateFieldGet(this, _DomStateHandler_coreTab, "f").mainFrameEnvironment.getUrl();
                    if (typeof filter === 'string' ? url !== filter : !new RegExp(filter).test(url))
                        return false;
                }
                if ([...__classPrivateFieldGet(this, _DomStateHandler_frameIds, "f").values()].includes(undefined))
                    return false;
                const assertionSets = await this.createAssertionSets();
                for (const [state, assertion] of assertionSets) {
                    if (!(await this.isAssertionValid(state, assertion))) {
                        return false;
                    }
                }
                return true;
            });
            if (revision !== __classPrivateFieldGet(this, _DomStateHandler_revision, "f"))
                return;
        }
        catch (err) {
            error = err;
        }
        if (didResolve === false && __classPrivateFieldGet(this, _DomStateHandler_onlyRunCallbackOnMatch, "f"))
            return;
        await __classPrivateFieldGet(this, _DomStateHandler_onMatchFn, "f").call(this, error, didResolve);
    }
    async isAssertionValid(state, assertion) {
        try {
            const stateResult = await state;
            if (stateResult instanceof Error)
                throw stateResult;
            if (assertion === undefined) {
                return !!stateResult;
            }
            if (typeof assertion === 'function') {
                const didPass = assertion(stateResult);
                if (isPromise(didPass)) {
                    throw new Error(`DomState Assertions can't return promises\n\n${assertion?.toString()}`);
                }
                return didPass === true;
            }
            return assertion === stateResult;
        }
        catch (err) {
            const message = String(err);
            if (NullPropertyAccessRegex.test(message) || NullPropertyAccessRegexNode16.test(message)) {
                return false;
            }
            throw err;
        }
    }
    async createAssertionSets() {
        const assertionSets = [];
        const declaration = this.domState.all((statePromise, assertion) => {
            assertionSets.push([Promise.resolve(statePromise).catch(err => err), assertion]);
        });
        if (isPromise(declaration))
            throw new Error('DomState definitions must be synchronous');
        // wait for all to complete
        for (const assertion of assertionSets) {
            await assertion[0];
        }
        return assertionSets;
    }
    async collectAssertionCommands(results = {}) {
        const previous = new Map(__classPrivateFieldGet(this, _DomStateHandler_idBySerializedCommand, "f"));
        __classPrivateFieldGet(this, _DomStateHandler_idBySerializedCommand, "f").clear();
        __classPrivateFieldSet(this, _DomStateHandler_rawCommandsById, {}, "f");
        __classPrivateFieldGet(this, _DomStateHandler_frameIds, "f").clear();
        // run first pass where we just collect all the commands
        // we're going to get periodic updates that we're going to intercept as mock results
        await __classPrivateFieldGet(this, _DomStateHandler_coreTab, "f").commandQueue.intercept((meta, command, ...args) => {
            var _a;
            const record = [meta.frameId, command, args];
            // see if already logged
            const serialized = this.getCommandKey(meta.frameId, command, args);
            let id = __classPrivateFieldGet(this, _DomStateHandler_idBySerializedCommand, "f").get(serialized);
            if (!id) {
                id = previous.get(serialized) ?? `${__classPrivateFieldSet(this, _DomStateHandler_commandIdCounter, (_a = __classPrivateFieldGet(this, _DomStateHandler_commandIdCounter, "f"), ++_a), "f")}-${command}`;
                // In-process listeners can normalize filters in place. Keep those writes
                // separate from the arguments reused when replaying the assertion.
                __classPrivateFieldGet(this, _DomStateHandler_rawCommandsById, "f")[id] = [
                    record[0],
                    command,
                    TypeSerializer_1.default.revive(TypeSerializer_1.default.replace(args)),
                ];
                __classPrivateFieldGet(this, _DomStateHandler_idBySerializedCommand, "f").set(serialized, id);
            }
            if (command === frameLookup) {
                __classPrivateFieldGet(this, _DomStateHandler_frameIds, "f").set(id, results[id]?.id);
                return results[id];
            }
        }, async () => {
            const runCommands = [];
            if (this.domState.url !== undefined)
                runCommands.push(__classPrivateFieldGet(this, _DomStateHandler_coreTab, "f").mainFrameEnvironment.getUrl());
            // trigger a run so we can see commands that get triggered
            const result = this.domState.all(statePromise => {
                runCommands.push(Promise.resolve(statePromise).catch(() => null));
            });
            if (isPromise(result))
                throw new Error('DomState all(assert) returns a Promise. Each state function must have synchronous assertions.');
            await Promise.all(runCommands);
        });
        for (const [, command] of Object.values(__classPrivateFieldGet(this, _DomStateHandler_rawCommandsById, "f"))) {
            if (command.includes('.waitFor'))
                throw new Error(`"${command}" can't be used inside a State assertion block. Use an equivalent function that checks current state - eg, waitForState(PaintingStable) -> isPaintingStable`);
        }
    }
    getCommandKey(frameId, command, args) {
        // A tab command has no frame ID. The serializer distinguishes undefined from null.
        return TypeSerializer_1.default.stringify([frameId ?? null, command, args]);
    }
}
_DomStateHandler_coreTab = new WeakMap(), _DomStateHandler_callsite = new WeakMap(), _DomStateHandler_jsPath = new WeakMap(), _DomStateHandler_listener = new WeakMap(), _DomStateHandler_frameIds = new WeakMap(), _DomStateHandler_idBySerializedCommand = new WeakMap(), _DomStateHandler_rawCommandsById = new WeakMap(), _DomStateHandler_waitingForResult = new WeakMap(), _DomStateHandler_commandIdCounter = new WeakMap(), _DomStateHandler_onMatchFn = new WeakMap(), _DomStateHandler_revision = new WeakMap(), _DomStateHandler_onlyRunCallbackOnMatch = new WeakMap(), _DomStateHandler_retryNumber = new WeakMap(), _DomStateHandler_flowCommandId = new WeakMap(), _DomStateHandler_flowHandlerId = new WeakMap();
exports.default = DomStateHandler;
function isPromise(value) {
    if (typeof value?.then !== 'function')
        return false;
    // Report the invalid declaration synchronously, even if its promise later rejects.
    void Promise.resolve(value).catch(() => null);
    return true;
}
//# sourceMappingURL=DomStateHandler.js.map
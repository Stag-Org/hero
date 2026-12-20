"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Worker = void 0;
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const EventSubscriber_1 = require("@stag-org/commons/lib/EventSubscriber");
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const utils_1 = require("@stag-org/commons/lib/utils");
const ConsoleMessage_1 = require("./ConsoleMessage");
const NetworkManager_1 = require("./NetworkManager");
class Worker extends eventUtils_1.TypedEventEmitter {
    get isInitializationSent() {
        return this.initializationSent.promise;
    }
    get id() {
        return this.targetInfo.targetId;
    }
    get url() {
        return this.targetInfo.url;
    }
    get type() {
        return this.targetInfo.type;
    }
    constructor(browserContext, parentNetworkManager, devtoolsSession, logger, targetInfo, waitingForDebugger = true) {
        super();
        this.hasLoadedResponse = false;
        this.initializationSent = (0, utils_1.createPromise)();
        this.events = new EventSubscriber_1.default();
        this.targetInfo = targetInfo;
        this.waitingForDebugger = waitingForDebugger;
        this.devtoolsSession = devtoolsSession;
        this.browserContext = browserContext;
        this.logger = logger.createChild(module, {
            workerTargetId: this.id,
            workerType: this.type,
        });
        this.networkManager = new NetworkManager_1.default(devtoolsSession, this.logger, browserContext.proxy, browserContext.secretKey);
        const session = this.devtoolsSession;
        this.events.on(session, 'Inspector.targetReloadedAfterCrash', () => {
            return this.initialize(parentNetworkManager);
        });
        this.events.once(session, 'disconnected', this.emit.bind(this, 'close'));
        this.isReady = this.initialize(parentNetworkManager).catch(err => err);
    }
    initialize(pageNetworkManager) {
        const { hooks } = this.browserContext;
        const result = Promise.all([
            this.networkManager.initializeFromParent(pageNetworkManager).catch(err => {
                // web workers can use parent network
                if (err.message.includes(`'Fetch.enable' wasn't found`))
                    return;
                throw err;
            }),
            this.type === 'shared_worker'
                ? this.devtoolsSession.send('Network.setCacheDisabled', { cacheDisabled: true })
                : null,
            this.initializeEmulation(hooks),
        ]);
        setImmediate(() => this.initializationSent.resolve());
        return result.then(() => undefined);
    }
    async evaluate(expression, isInitializationScript = false) {
        if (!isInitializationScript)
            await this.isReady;
        const result = await this.devtoolsSession.send('Runtime.evaluate', {
            expression,
            // To be able to use awaitPromise the event loop must be running, which is not the
            // case during our initialization script: the worker is still waiting for the debugger.
            awaitPromise: !isInitializationScript,
            // contextId,
            returnByValue: true,
        });
        if (result.exceptionDetails) {
            throw ConsoleMessage_1.default.exceptionToError(result.exceptionDetails);
        }
        const remote = result.result;
        if (remote.objectId)
            this.devtoolsSession.disposeRemoteObject(remote);
        return remote.value;
    }
    close() {
        this.devtoolsSession.send('Target.closeTarget', { targetId: this.id }).catch(() => undefined);
        this.networkManager.close();
        this.cancelPendingEvents('Worker closing', ['close']);
        this.events.close();
    }
    toJSON() {
        return {
            id: this.id,
            url: this.url,
            type: this.type,
        };
    }
    async initializeEmulation(hooks) {
        if (!hooks.onNewWorker) {
            await this.devtoolsSession.send('Runtime.runIfWaitingForDebugger');
            return;
        }
        // The worker was created paused (waitForDebuggerOnStart), so it runs no script until
        // Runtime.runIfWaitingForDebugger. Chrome handles a session's commands in order, so the
        // emulator's Runtime.evaluate runs before the worker's first line, without the Debugger domain
        // (no breakpoint a page could time). Shared workers on Chrome before 158 are the exception (see
        // needsLineZeroBreakpoint).
        if (!this.waitingForDebugger && !this.url.startsWith('blob:')) {
            this.logger.warn('Worker.emulationMayBeLate', {
                url: this.url,
                reason: 'The worker was already running when Hero attached to it.',
            });
        }
        try {
            const emulationPromises = [hooks.onNewWorker(this)];
            const holdWithBreakpoint = this.needsLineZeroBreakpoint();
            if (holdWithBreakpoint) {
                emulationPromises.push(this.devtoolsSession.send('Debugger.enable'), this.devtoolsSession.send('Debugger.setBreakpointByUrl', {
                    lineNumber: 0,
                    url: this.url,
                }));
            }
            // Service worker will lock up without this! This happens because of deadlock in chromium
            // where debugger is waiting for worker to be created but this only happens after runIfWaitingForDebugger.
            // The commands queued before it still run first.
            // https://issues.chromium.org/issues/40830027, https://issues.chromium.org/issues/40811832
            if (this.type === 'service_worker') {
                emulationPromises.push(this.devtoolsSession.send('Runtime.runIfWaitingForDebugger'));
            }
            await Promise.all(emulationPromises);
            await this.resumeAfterEmulation(holdWithBreakpoint);
        }
        catch (error) {
            if (error instanceof IPendingWaitEvent_1.CanceledPromiseError)
                return;
            await this.resumeAfterEmulation(this.needsLineZeroBreakpoint()).catch(() => null);
            this.logger.warn('Emulator.onNewWorkerError', {
                url: this.url,
                error,
            });
            throw error;
        }
    }
    // Before Chrome 158, a shared worker could start its script before the commands Hero queued while
    // it waited for the debugger (seen on Chrome 130 and 135), so only a line-0 breakpoint holds it.
    // Chrome 158 runs the queued commands first, so newer Chrome needs no Debugger domain.
    needsLineZeroBreakpoint() {
        if (this.type !== 'shared_worker' || this.url.startsWith('blob:'))
            return false;
        const majorVersion = this.browserContext.browser.majorVersion;
        return majorVersion > 0 && majorVersion < 158;
    }
    async resumeAfterEmulation(withBreakpoint) {
        await Promise.all([
            withBreakpoint ? this.devtoolsSession.send('Debugger.disable') : null,
            this.devtoolsSession.send('Runtime.runIfWaitingForDebugger'),
        ]);
    }
}
exports.Worker = Worker;
//# sourceMappingURL=Worker.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Worker = void 0;
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const utils_1 = require("@stag-org/commons/lib/utils");
const Timer_1 = __importDefault(require("@stag-org/commons/lib/Timer"));
const ConsoleMessage_1 = __importDefault(require("./ConsoleMessage"));
const NetworkManager_1 = __importDefault(require("./NetworkManager"));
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
        // expressions to run once all of the worker's globals exist, before its script (#305)
        this.beforeScriptExecution = [];
        // settles once the worker passed the pause before its script, or closed; resolved now when it has no such pause
        this.beforeScriptPause = Promise.resolve();
        this.events = new EventSubscriber_1.default();
        this.closed = false;
        this.targetInfo = targetInfo;
        this.waitingForDebugger = waitingForDebugger;
        this.devtoolsSession = devtoolsSession;
        this.browserContext = browserContext;
        this.logger = logger.createChild(module, {
            workerTargetId: this.id,
            workerType: this.type,
        });
        this.networkManager = new NetworkManager_1.default(devtoolsSession, this.logger, browserContext.proxy, browserContext.secretKey);
        if (this.type === 'shared_worker') {
            // Shared workers can outlive their original page. Avoid attributing
            // requests to another origin or guessing between multiple tabs.
            this.networkManager.findReplacementParent = () => {
                const origin = originOf(this.url);
                if (!origin || origin === 'null')
                    return;
                const pages = [...browserContext.pagesById.values()].filter(page => !page.isClosed && originOf(page.mainFrame?.url) === origin);
                return pages.length === 1 ? pages[0].networkManager : undefined;
            };
        }
        const session = this.devtoolsSession;
        this.onEventListenerAdded = event => {
            if (event !== 'page-error')
                return;
            this.onEventListenerAdded = undefined;
            this.events.on(session, 'Runtime.exceptionThrown', ({ exceptionDetails }) => {
                this.emit('page-error', { error: ConsoleMessage_1.default.exceptionToError(exceptionDetails) });
            });
            void session.send('Runtime.enable').catch(error => {
                if (!this.closed)
                    this.logger.warn('Worker.errorSubscription', { error });
            });
        };
        this.events.on(session, 'Inspector.targetReloadedAfterCrash', () => {
            this.isReady = this.initialize(parentNetworkManager).catch(err => err);
        });
        this.events.once(session, 'disconnected', () => this.didClose());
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
        if (!isInitializationScript) {
            await this.isReady;
            // an expression sent while the breakpoint before the worker's script is set would stop at it itself
            const startup = new Timer_1.default(30_000);
            try {
                await startup.waitForPromise(this.beforeScriptPause, 'Worker startup did not complete');
            }
            finally {
                startup.clear();
            }
        }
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
    evaluateBeforeScriptExecution(expression) {
        this.beforeScriptExecution.push(expression);
    }
    close() {
        if (this.closed)
            return;
        this.devtoolsSession.send('Target.closeTarget', { targetId: this.id }).catch(() => undefined);
        this.didClose();
    }
    didClose() {
        if (this.closed)
            return;
        this.closed = true;
        this.networkManager.close();
        this.cancelPendingEvents('Worker closing', ['close']);
        this.events.close();
        this.emit('close');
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
        // needsLineZeroBreakpoint), and so is emulation that needs all of the worker's globals (see
        // holdBeforeScriptExecution).
        if (!this.waitingForDebugger && !this.url.startsWith('blob:')) {
            this.logger.warn('Worker.emulationMayBeLate', {
                url: this.url,
                reason: 'The worker was already running when Hero attached to it.',
            });
        }
        try {
            const emulationPromises = [hooks.onNewWorker(this)];
            const holdWithBreakpoint = this.needsLineZeroBreakpoint();
            const holdBeforeScript = this.beforeScriptExecution.length > 0;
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
                if (holdBeforeScript)
                    emulationPromises.push(this.evaluateBeforeScriptExpressionsNow());
                emulationPromises.push(this.devtoolsSession.send('Runtime.runIfWaitingForDebugger'));
            }
            await Promise.all(emulationPromises);
            // after the emulator's own Runtime.evaluate calls: one sent after the breakpoint would stop at it
            if (holdBeforeScript && this.type !== 'service_worker') {
                await this.holdBeforeScriptExecution();
            }
            // the pause before the script turns the Debugger domain off itself
            await this.resumeAfterEmulation(holdWithBreakpoint && !holdBeforeScript);
        }
        catch (error) {
            if (error instanceof IPendingWaitEvent_1.CanceledPromiseError)
                return;
            await this.resumeAfterEmulation(this.needsLineZeroBreakpoint() || this.beforeScriptExecution.length > 0).catch(() => null);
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
    /**
     * A worker waiting for the debugger has only some of its globals: Chrome installs the rest (BarcodeDetector, GPU,
     * USB, Cache and about 90 others on Chrome 158) when the worker starts, after Runtime.runIfWaitingForDebugger. So
     * emulation that removes or orders those globals pauses the worker once, at the instrumentation breakpoint before
     * its script, when they all exist (#305). The Debugger domain is off again before any of the worker's code runs,
     * so the worker's script can't see it (a `debugger` statement doesn't stop).
     */
    holdBeforeScriptExecution() {
        const session = this.devtoolsSession;
        let breakpointId;
        const passed = (0, utils_1.createPromise)();
        this.beforeScriptPause = passed.promise;
        this.events.once(session, 'disconnected', () => passed.resolve());
        // Only the worker's script should stop here, and it has an absolute url (http:, https:, blob:, data:). An evaluated
        // expression has none, or the emulator's bare script name: let it run and keep waiting. (The emulator's own
        // expressions were sent before the breakpoint, and evaluate() waits for this pause.)
        const listener = this.events.on(session, 'Debugger.paused', event => {
            const url = event.data?.url ?? '';
            if (event.reason === 'instrumentation' && !/^[a-z][a-z0-9+.-]*:/i.test(url)) {
                session.send('Debugger.resume').catch(() => null);
                return;
            }
            this.events.off(listener);
            const expressions = this.beforeScriptExecution.splice(0);
            const ran = expressions.map(async (expression) => {
                const result = await session.send('Runtime.evaluate', { expression, returnByValue: true });
                if (!result.exceptionDetails)
                    return;
                this.logger.warn('Worker.beforeScriptExecutionError', {
                    url: this.url,
                    error: ConsoleMessage_1.default.exceptionToError(result.exceptionDetails),
                });
            });
            // sent in this order: Chrome handles a session's commands in turn, so the expressions run before the resume
            void Promise.all([
                ...ran,
                breakpointId ? session.send('Debugger.removeBreakpoint', { breakpointId }) : null,
                session.send('Debugger.resume'),
                session.send('Debugger.disable'),
            ])
                .catch(error => {
                if (error instanceof IPendingWaitEvent_1.CanceledPromiseError)
                    return;
                this.logger.warn('Worker.beforeScriptExecutionError', { url: this.url, error });
            })
                .finally(() => passed.resolve());
        });
        return Promise.all([
            session.send('Debugger.enable'),
            session
                .send('Debugger.setInstrumentationBreakpoint', { instrumentation: 'beforeScriptExecution' })
                .then(result => (breakpointId = result.breakpointId)),
        ]);
    }
    /**
     * Service workers aren't held before their script: Hero attaches to one through two sessions (the browser's and its
     * page's), and the second session's Runtime.runIfWaitingForDebugger can release the first one's pause. They get the
     * expressions at once, as before #305, so globals Chrome adds when the worker starts are still out of their reach.
     */
    evaluateBeforeScriptExpressionsNow() {
        const expressions = this.beforeScriptExecution.splice(0);
        return Promise.all(expressions.map(expression => this.devtoolsSession.send('Runtime.evaluate', { expression, returnByValue: true })));
    }
    async resumeAfterEmulation(withBreakpoint) {
        await Promise.all([
            withBreakpoint ? this.devtoolsSession.send('Debugger.disable') : null,
            this.devtoolsSession.send('Runtime.runIfWaitingForDebugger'),
        ]);
    }
}
exports.Worker = Worker;
function originOf(url) {
    try {
        return url ? new URL(url).origin : undefined;
    }
    catch {
        return undefined;
    }
}
//# sourceMappingURL=Worker.js.map
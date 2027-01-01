"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const TimeoutError_1 = __importDefault(require("@stag-org/commons/interfaces/TimeoutError"));
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const CoreCommandQueue_1 = __importDefault(require("./CoreCommandQueue"));
const CoreEventHeap_1 = __importDefault(require("./CoreEventHeap"));
const Resource_1 = require("./Resource");
const CoreFrameEnvironment_1 = __importDefault(require("./CoreFrameEnvironment"));
const Dialog_1 = require("./Dialog");
const DomStateHandler_1 = __importDefault(require("./DomStateHandler"));
const FlowCommands_1 = __importDefault(require("./FlowCommands"));
class CoreTab {
    get mainFrameEnvironment() {
        // created in the constructor and never removed
        return this.frameEnvironmentsById.get(this.mainFrameId);
    }
    constructor(meta, connection, coreSession) {
        this.frameEnvironmentsById = new Map();
        this.flowCommands = new FlowCommands_1.default(this);
        this.handlingFlow = false;
        this.flowHandlers = [];
        const { tabId, sessionId, frameId, sessionName } = meta;
        this.tabId = tabId;
        this.sessionId = sessionId;
        this.mainFrameId = frameId;
        this.meta = {
            sessionId,
            tabId,
            sessionName,
        };
        this.connection = connection;
        this.commandQueue = new CoreCommandQueue_1.default(this.meta, connection, coreSession, coreSession.callsiteLocator);
        this.commandQueue.registerCommandRetryHandlerFn(this.shouldRetryFlowHandlers.bind(this));
        this.coreSession = coreSession;
        this.eventHeap = new CoreEventHeap_1.default(this.meta, connection, coreSession, coreSession.callsiteLocator);
        this.frameEnvironmentsById.set(frameId, new CoreFrameEnvironment_1.default(this, meta));
        const resolvedThis = Promise.resolve(this);
        this.eventHeap.registerEventInterceptors({
            resource: Resource_1.createResource.bind(null, resolvedThis),
            dialog: Dialog_1.createDialog.bind(null, resolvedThis),
        });
    }
    async waitForState(state, options = { timeoutMs: 30e3 }, sourceCode) {
        const callstack = sourceCode?.callstack ?? new Error().stack.slice(8);
        const callsitePath = sourceCode?.callsitePath ?? this.coreSession.callsiteLocator.getCurrent();
        if (typeof state === 'function') {
            state = { all: state };
        }
        const handler = new DomStateHandler_1.default(state, undefined, this, callsitePath, {
            flowCommand: this.flowCommands.runningFlowCommand,
        });
        try {
            await handler.waitFor(options.timeoutMs);
        }
        catch (thrown) {
            const error = thrown;
            if (!error.stack?.includes(callstack))
                error.stack += `\n${callstack}`;
            this.commandQueue.decorateErrorStack(error, callsitePath);
            if (!(error instanceof TimeoutError_1.default))
                throw error;
            // Retry state after each flow handler, but do not retry the timeout
            for (let i = 0; i < CoreCommandQueue_1.default.maxCommandRetries; i += 1) {
                this.commandQueue.retryingCommand = {
                    command: CoreTab.waitForStateCommandPlaceholder,
                    retryNumber: i,
                };
                this.commandQueue.recordFailure(error, this.commandQueue.retryingCommand);
                const { triggeredFlowHandler } = await this.triggerFlowHandlers();
                if (!triggeredFlowHandler)
                    break;
                if (this.flowCommands.isRunning)
                    throw error;
                const didPass = await handler.check(true);
                if (didPass)
                    return;
            }
            throw error;
        }
    }
    async validateState(state, callsitePath) {
        if (typeof state === 'function') {
            state = { all: state };
        }
        const handler = new DomStateHandler_1.default(state, undefined, this, callsitePath);
        return await handler.check();
    }
    async registerFlowHandler(name, state, handlerFn, callsitePath) {
        const id = this.flowHandlers.length + 1;
        if (typeof state === 'function') {
            state = { all: state };
        }
        this.flowHandlers.push({ id, name, state, callsitePath, handlerFn });
        await this.commandQueue.runOutOfBand('Tab.registerFlowHandler', name, id, callsitePath);
    }
    async runFlowCommand(commandFn, exitState, callsitePath, options) {
        if (typeof exitState === 'function') {
            exitState = { all: exitState };
        }
        const startStack = new Error('').stack.slice(8);
        const flowCommand = await this.flowCommands.create(commandFn, exitState, callsitePath, options);
        try {
            return await flowCommand.run();
        }
        catch (thrown) {
            const error = thrown;
            const startingTrace = `${'------FLOW COMMAND'.padEnd(50, '-')}\n${startStack}`;
            if (!error.stack?.includes(startStack.split(/\r?\n/g).pop() ?? '')) {
                this.commandQueue.appendTrace(error, startingTrace);
            }
            throw error;
        }
    }
    async shouldRetryFlowHandlers(command, error) {
        if (error instanceof IPendingWaitEvent_1.CanceledPromiseError)
            return false;
        if (
        // NOTE: waitForState is also handled in it's own fn
        command?.command === 'FrameEnvironment.execJsPath' ||
            command?.command === 'FrameEnvironment.interact' ||
            command?.command === CoreTab.waitForStateCommandPlaceholder) {
            const { triggeredFlowHandler } = await this.triggerFlowHandlers();
            return triggeredFlowHandler !== undefined;
        }
        return false;
    }
    async triggerFlowHandlers() {
        if (this.handlingFlow)
            return { matchedFlowHandlers: [] };
        this.handlingFlow = true;
        try {
            return await this.checkAndRunFlowHandlers();
        }
        finally {
            this.handlingFlow = false;
        }
    }
    async checkAndRunFlowHandlers() {
        const matchingStates = [];
        await Promise.all(this.flowHandlers.map(async (flowHandler) => {
            const handler = new DomStateHandler_1.default(flowHandler.state, undefined, this, flowHandler.callsitePath, { flowHandlerId: flowHandler.id });
            try {
                if (await handler.check()) {
                    matchingStates.push(flowHandler);
                }
            }
            catch (err) {
                await flowHandler.handlerFn(err);
            }
        }));
        matchingStates.sort((a, b) => this.flowHandlers.indexOf(a) - this.flowHandlers.indexOf(b));
        if (!matchingStates.length)
            return { matchedFlowHandlers: matchingStates };
        try {
            const flowHandler = matchingStates[0];
            this.flowCommands.didRunFlowHandlers();
            this.commandQueue.setCommandMetadata({ activeFlowHandlerId: flowHandler.id });
            await flowHandler.handlerFn();
            return { triggeredFlowHandler: flowHandler, matchedFlowHandlers: matchingStates };
        }
        finally {
            this.commandQueue.setCommandMetadata({ activeFlowHandlerId: undefined });
        }
    }
    async getCoreFrameEnvironments() {
        const frameMetas = await this.commandQueue.run('Tab.getFrameEnvironments');
        const live = new Set(frameMetas.map(x => x.id));
        for (const id of this.frameEnvironmentsById.keys()) {
            if (!live.has(id))
                this.frameEnvironmentsById.delete(id);
        }
        for (const frameMeta of frameMetas) {
            this.getCoreFrameForMeta(frameMeta);
        }
        return [...this.frameEnvironmentsById.values()];
    }
    getCoreFrameForMeta(frameMeta) {
        let frameEnvironment = this.frameEnvironmentsById.get(frameMeta.id);
        if (!frameEnvironment) {
            const meta = { ...this.meta, frameId: frameMeta.id };
            frameEnvironment = new CoreFrameEnvironment_1.default(this, meta, frameMeta.parentFrameId);
            this.frameEnvironmentsById.set(frameMeta.id, frameEnvironment);
        }
        return frameEnvironment;
    }
    async getResourceProperty(id, propertyPath) {
        return await this.commandQueue.runOutOfBand('Tab.getResourceProperty', id, propertyPath);
    }
    async configure(options) {
        await this.commandQueue.run('Tab.configure', options);
    }
    async detachResource(name, resourceId) {
        return await this.commandQueue.run('Tab.detachResource', name, resourceId, Date.now());
    }
    async goto(href, options) {
        return await this.commandQueue.run('Tab.goto', href, options);
    }
    async waitForChallenge(options) {
        return await this.commandQueue.run('Tab.waitForChallenge', options);
    }
    async getChallenges() {
        return await this.commandQueue.run('Tab.getChallenges');
    }
    async goBack(options) {
        return await this.commandQueue.run('Tab.goBack', options);
    }
    async goForward(options) {
        return await this.commandQueue.run('Tab.goForward', options);
    }
    async findResource(filter, options) {
        return await this.commandQueue.run('Tab.findResource', filter, options);
    }
    async findResources(filter, options) {
        return await this.commandQueue.run('Tab.findResources', filter, options);
    }
    async reload(options) {
        return await this.commandQueue.run('Tab.reload', options);
    }
    async exportUserProfile() {
        return await this.commandQueue.run('Session.exportUserProfile');
    }
    async takeScreenshot(options) {
        return await this.commandQueue.run('Tab.takeScreenshot', options);
    }
    async waitForFileChooser(options) {
        const prompt = await this.commandQueue.run('Tab.waitForFileChooser', options);
        if (!this.frameEnvironmentsById.has(prompt.frameId))
            await this.getCoreFrameEnvironments();
        return prompt;
    }
    async waitForResources(filter, opts) {
        return await this.commandQueue.run('Tab.waitForResources', filter, opts);
    }
    async waitForMillis(millis) {
        await this.commandQueue.run('Tab.waitForMillis', millis);
    }
    async waitForNewTab(opts) {
        const sessionMeta = await this.commandQueue.run('Tab.waitForNewTab', opts);
        return this.coreSession.addTab(sessionMeta);
    }
    async focusTab() {
        await this.commandQueue.run('Tab.focus');
    }
    async dismissDialog(accept, promptText) {
        await this.commandQueue.runOutOfBand('Tab.dismissDialog', accept, promptText);
    }
    onDisconnect(listener) {
        this.connection.on('disconnected', listener);
        if (this.connection.disconnectAction)
            listener();
        return () => this.connection.off('disconnected', listener);
    }
    async addEventListener(jsPath, eventType, listenerFn, options, extras) {
        if (this.commandQueue.commandMetadata) {
            const provided = Object.fromEntries(Object.entries(extras ?? {}).filter(([, v]) => v !== undefined));
            extras = { ...this.commandQueue.commandMetadata, ...provided };
        }
        await this.eventHeap.addListener(jsPath, eventType, listenerFn, options, extras);
    }
    async removeEventListener(jsPath, eventType, listenerFn, options, extras) {
        if (this.commandQueue.commandMetadata) {
            extras ??= {};
            Object.assign(extras, this.commandQueue.commandMetadata);
        }
        await this.eventHeap.removeListener(jsPath, eventType, listenerFn, options, extras);
    }
    async flush() {
        for (const frame of this.frameEnvironmentsById.values()) {
            await frame.commandQueue.flush();
        }
        await this.commandQueue.flush();
    }
    async close() {
        await this.flush();
        await this.commandQueue.run('Tab.close');
        const session = this.connection.getSession(this.sessionId);
        session?.removeTab(this);
    }
}
CoreTab.waitForStateCommandPlaceholder = 'waitForState';
exports.default = CoreTab;
//# sourceMappingURL=CoreTab.js.map
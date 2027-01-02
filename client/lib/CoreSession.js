"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const events_1 = require("events");
const Logger_1 = require("@stag-org/commons/lib/Logger");
const addGlobalInstance_1 = __importDefault(require("@stag-org/commons/lib/addGlobalInstance"));
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const CoreCommandQueue_1 = __importDefault(require("./CoreCommandQueue"));
const CoreEventHeap_1 = __importDefault(require("./CoreEventHeap"));
const CoreTab_1 = __importDefault(require("./CoreTab"));
const CoreKeepAlivePrompt_1 = __importDefault(require("./CoreKeepAlivePrompt"));
class CoreSession extends eventUtils_1.TypedEventEmitter {
    get lastCommandId() {
        return this.commandId;
    }
    get nextCommandId() {
        this.commandId += 1;
        return this.commandId;
    }
    get firstTab() {
        return [...this.tabsById.values()][0];
    }
    constructor(sessionMeta, connectionToCore, options, callsiteLocator) {
        super();
        this.tabsById = new Map();
        this.emitter = new events_1.EventEmitter();
        this.commandId = 0;
        this.keepAlivePrompt = null;
        this.isClosing = false;
        this.isClosed = false;
        this.closingPromise = null;
        const { sessionName, mode } = options;
        this.mode = mode;
        const { sessionId, sessionToken } = sessionMeta;
        this.sessionId = sessionId;
        this.sessionToken = sessionToken;
        this.commandId = sessionMeta.lastCommandId ?? 0;
        this.sessionName = sessionName;
        this.callsiteLocator = callsiteLocator;
        this.meta = {
            sessionId,
        };
        this.connectionToCore = connectionToCore;
        if (sessionName)
            Logger_1.loggerSessionIdNames.set(sessionId, sessionName);
        this.commandQueue = new CoreCommandQueue_1.default({ sessionId, sessionName }, connectionToCore, this, this.callsiteLocator);
        this.eventHeap = new CoreEventHeap_1.default(this.meta, connectionToCore, this, this.callsiteLocator);
        if (sessionMeta.tabId != null)
            this.addTab(sessionMeta);
    }
    onEvent(meta, listenerId, eventData, lastCommandId) {
        if (lastCommandId && lastCommandId > this.commandId) {
            this.commandId = lastCommandId;
        }
        if (meta.tabId) {
            const coreTab = this.tabsById.get(meta.tabId);
            coreTab?.eventHeap?.incomingEvent(meta, listenerId, eventData);
        }
        else {
            this.eventHeap.incomingEvent(meta, listenerId, eventData);
        }
    }
    request(url, init) {
        return this.commandQueue.run('Session.request', url, init);
    }
    getHeroMeta() {
        return this.commandQueue.run('Session.getHeroMeta');
    }
    getCdpEndpoint() {
        return this.commandQueue.run('Session.getCdpEndpoint');
    }
    async newTab() {
        const meta = await this.commandQueue.run('Session.newTab');
        if (!meta)
            throw new Error('A browserless session cannot open tabs.');
        return this.addTab(meta);
    }
    async getTabs() {
        const tabSessionMetas = await this.commandQueue.run('Session.getTabs');
        const current = new Set(tabSessionMetas.map(x => x.tabId));
        for (const id of this.tabsById.keys()) {
            if (!current.has(id))
                this.tabsById.delete(id);
        }
        for (const tabMeta of tabSessionMetas) {
            this.addTab(tabMeta);
        }
        return [...this.tabsById.values()];
    }
    addTab(tabMeta) {
        let coreTab = this.tabsById.get(tabMeta.tabId);
        if (!coreTab) {
            coreTab = new CoreTab_1.default({ ...tabMeta, sessionName: this.sessionName }, this.connectionToCore, this);
            this.tabsById.set(tabMeta.tabId, coreTab);
        }
        return coreTab;
    }
    removeTab(tab) {
        this.tabsById.delete(tab.tabId);
    }
    // START OF PRIVATE APIS FOR DATASTORE /////////////////////////////////////////////////////////////
    recordOutput(changes) {
        for (const change of changes) {
            change.lastCommandId = this.lastCommandId;
        }
        this.commandQueue.record({ command: 'Session.recordOutput', args: changes });
    }
    async setSnippet(key, value) {
        await this.commandQueue.run('Session.setSnippet', key, value, Date.now());
    }
    async getCollectedAssetNames(sessionId) {
        return await this.commandQueue.run('Session.getCollectedAssetNames', sessionId);
    }
    async getSnippets(sessionId, name) {
        return await this.commandQueue.run('Session.getSnippets', sessionId, name);
    }
    async getDetachedElements(sessionId, name) {
        return await this.commandQueue.run('Session.getDetachedElements', sessionId, name);
    }
    async getDetachedResources(sessionId, name) {
        return await this.commandQueue.run('Session.getDetachedResources', sessionId, name);
    }
    // END OF PRIVATE APIS FOR DATASTORE ///////////////////////////////////////////////////////////////
    // A lost transport cannot deliver the remote close event. A deadline cannot
    // wait behind the very command (or output flush) that exceeded the budget.
    terminate(error, closeRemote) {
        if (this.isClosed)
            return;
        this.commandQueue.stop(error);
        for (const tab of this.tabsById.values())
            tab.commandQueue.stop(error);
        if (closeRemote) {
            void this.commandQueue.runOutOfBand('Session.close', true).catch(() => null);
        }
        this.finishClose();
    }
    async close(force = false) {
        await this.closingPromise;
        if (this.isClosing || this.isClosed)
            return;
        try {
            this.isClosing = true;
            this.closeCliPrompt();
            this.closingPromise = this.doClose(force);
            const result = await this.closingPromise;
            this.closingPromise = null;
            if (result?.didKeepAlive === true && !this.isClosed) {
                this.isClosing = false;
                const didClose = new Resolvable_1.default();
                this.once('close', didClose.resolve);
                await this.addEventListener(null, 'close', didClose.resolve);
                if (this.isClosed)
                    return;
                await this.watchRelaunchLogs();
                if (this.isClosed)
                    return;
                this.keepAlivePrompt = new CoreKeepAlivePrompt_1.default(result.message ?? '', this.close.bind(this, true));
                await didClose;
            }
        }
        finally {
            this.finishClose();
        }
    }
    finishClose() {
        if (this.isClosed)
            return;
        this.isClosed = true;
        this.closeCliPrompt();
        Logger_1.loggerSessionIdNames.delete(this.sessionId);
        this.emit('close');
    }
    async addEventListener(jsPath, eventType, listenerFn, options) {
        if (eventType === 'command') {
            this.emitter.on(eventType, listenerFn);
        }
        else {
            await this.eventHeap.addListener(jsPath, eventType, listenerFn, options);
        }
    }
    async removeEventListener(jsPath, eventType, listenerFn) {
        if (eventType === 'command') {
            this.emitter.off(eventType, listenerFn);
        }
        else {
            await this.eventHeap.removeListener(jsPath, eventType, listenerFn);
        }
    }
    async pause() {
        await this.commandQueue.run('Session.pauseCommands');
    }
    async doClose(force) {
        await this.commandQueue.flush();
        for (const tab of this.tabsById.values()) {
            await tab.flush();
        }
        return await this.commandQueue.runOutOfBand('Session.close', force);
    }
    closeCliPrompt() {
        if (this.keepAlivePrompt) {
            this.keepAlivePrompt.close();
            this.keepAlivePrompt = null;
        }
    }
    async watchRelaunchLogs() {
        await this.addEventListener(null, 'rerun-stdout', msg => process.stdout.write(msg));
        await this.addEventListener(null, 'rerun-stderr', msg => process.stderr.write(msg));
        await this.addEventListener(null, 'rerun-kept-alive', () => {
            if (!this.keepAlivePrompt?.message)
                return;
            // biome-ignore lint/suspicious/noConsole: prints to the console on purpose
            console.log(this.keepAlivePrompt.message);
        });
    }
}
exports.default = CoreSession;
(0, addGlobalInstance_1.default)(CoreSession);
//# sourceMappingURL=CoreSession.js.map
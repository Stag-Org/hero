"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const addGlobalInstance_1 = __importDefault(require("@stag-org/commons/lib/addGlobalInstance"));
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const net_1 = require("@stag-org/net");
const DisconnectedError_1 = __importDefault(require("@stag-org/net/errors/DisconnectedError"));
const CallsiteLocator_1 = __importDefault(require("../lib/CallsiteLocator"));
const CoreCommandQueue_1 = __importDefault(require("../lib/CoreCommandQueue"));
const CoreSessions_1 = __importDefault(require("../lib/CoreSessions"));
const DisconnectedFromCoreError_1 = __importDefault(require("./DisconnectedFromCoreError"));
const { log } = (0, Logger_1.default)(module);
class ConnectionToHeroCore extends net_1.ConnectionToCore {
    constructor(transport, options, callsiteLocator) {
        super(transport);
        this.queuesStopped = false;
        this.options = options ?? {};
        this.commandQueue = new CoreCommandQueue_1.default(null, this, null, callsiteLocator ?? new CallsiteLocator_1.default());
        // Only the first session may enter the queue worker before Core negotiates capacity.
        this.coreSessions = new CoreSessions_1.default(this, 1, this.options.instanceTimeoutMillis);
        this.hooks.afterConnectFn = this.afterConnect.bind(this);
        this.hooks.beforeDisconnectFn = this.beforeDisconnect.bind(this);
        this.hooks.afterDisconnectHook = this.afterDisconnectHook.bind(this);
    }
    ///////  SESSION FUNCTIONS  //////////////////////////////////////////////////////////////////////////////////////////
    sendRequest(payload, timeoutMs) {
        return super.sendRequest(payload, timeoutMs);
    }
    hasActiveSessions() {
        return this.coreSessions.size > 0;
    }
    async createSession(options, callsiteLocator, signal) {
        try {
            return await this.coreSessions.create(options, callsiteLocator, signal);
        }
        catch (error) {
            if (error instanceof DisconnectedError_1.default && this.disconnectAction)
                return null;
            throw error;
        }
    }
    getSession(sessionId) {
        return this.coreSessions.get(sessionId);
    }
    async logUnhandledError(error) {
        await this.commandQueue.run('Core.logUnhandledError', error);
    }
    async afterConnect(connectAction) {
        if (this.queuesStopped) {
            this.commandQueue.reset();
            this.coreSessions = new CoreSessions_1.default(this, 1, this.options.instanceTimeoutMillis);
            this.queuesStopped = false;
        }
        const connectOptions = {
            maxConcurrentClientCount: this.options.maxConcurrency,
            maxConcurrentClientsPerBrowser: this.options.maxConcurrency,
            version: this.options.version,
        };
        const connectResult = await this.sendRequest({
            startTime: connectAction.startTime,
            command: 'Core.connect',
            args: [connectOptions],
        });
        if (connectResult) {
            const { maxConcurrency } = connectResult;
            if (maxConcurrency &&
                (!this.options.maxConcurrency || maxConcurrency < this.options.maxConcurrency)) {
                log.info('Overriding max concurrency with Core value', {
                    maxConcurrency,
                    sessionId: null,
                });
                this.options.maxConcurrency = maxConcurrency;
            }
        }
        this.coreSessions.concurrency = this.options.maxConcurrency ?? 10;
    }
    async afterDisconnectHook() {
        this.queuesStopped = true;
        this.coreSessions.stop(new DisconnectedFromCoreError_1.default(this.transport.host));
        this.commandQueue.stop(new DisconnectedFromCoreError_1.default(this.transport.host));
    }
    async beforeDisconnect(disconnectAction) {
        this.queuesStopped = true;
        const hasSessions = this.coreSessions?.size > 0;
        this.commandQueue.stop(new DisconnectedFromCoreError_1.default(this.transport.host));
        const connectAction = this.connectAction;
        this.coreSessions.stop(!this.transport.isConnected && !connectAction
            ? new Error(`No host connection was established (${this.transport.host})`)
            : new DisconnectedFromCoreError_1.default(this.transport.host));
        if (connectAction && !connectAction?.resolvable.isResolved) {
            if (hasSessions && !connectAction.isAutomatic) {
                connectAction.resolvable.reject(new DisconnectedFromCoreError_1.default(this.transport.host));
            }
            else {
                connectAction.resolvable.resolve();
            }
        }
        if (this.transport.isConnected) {
            await this.sendRequest({
                command: 'Core.disconnect',
                startTime: disconnectAction.startTime,
                args: [disconnectAction.error],
            }, 2e3).catch(err => err);
        }
    }
    onEvent(payload) {
        const { meta, listenerId, data, lastCommandId } = payload;
        const session = meta?.sessionId ? this.getSession(meta.sessionId) : undefined;
        session?.onEvent(meta, listenerId, data, lastCommandId);
        this.emit('event', { event: payload });
    }
    static remote(address, authToken) {
        address = ConnectionToHeroCore.resolveHost(address);
        const transport = new net_1.WsTransportToCore(address, { authToken });
        return new ConnectionToHeroCore(transport);
    }
    static resolveHost(host) {
        if (host.endsWith('/hero'))
            return host;
        if (!host.endsWith('/'))
            host += '/';
        if (!host.endsWith('hero'))
            host += 'hero';
        return host;
    }
}
exports.default = ConnectionToHeroCore;
(0, addGlobalInstance_1.default)(ConnectionToHeroCore);
//# sourceMappingURL=ConnectionToHeroCore.js.map
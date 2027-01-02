"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const TypeSerializer_1 = __importDefault(require("@stag-org/commons/lib/TypeSerializer"));
const utils_1 = require("@stag-org/commons/lib/utils");
const WebSocket = require("ws");
const DisconnectedError_1 = __importDefault(require("../errors/DisconnectedError"));
const WsUtils_1 = require("./WsUtils");
class WsTransportToCore extends eventUtils_1.TypedEventEmitter {
    get isConnected() {
        return this.connectPromise?.isResolved === true && (0, WsUtils_1.isWsOpen)(this.webSocket);
    }
    constructor(host, options = {}) {
        super();
        this.options = options;
        this.isDisconnecting = false;
        this.events = new EventSubscriber_1.default();
        const limit = options.maxResponseBytes;
        // The ws receiver stores maxPayload as a signed 32-bit integer. Zero
        // or a wrapped value could inadvertently disable the bound.
        if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 0x7fffffff)) {
            throw new RangeError('maxResponseBytes must be an integer from 1 to 2147483647');
        }
        if (typeof host === 'string') {
            this.setHost(host);
        }
        this.onMessage = this.onMessage.bind(this);
        this.disconnect = this.disconnect.bind(this);
        this.setHost = this.setHost.bind(this);
        this.hostPromise = Promise.resolve(host).then(this.setHost);
    }
    async send(payload) {
        if (!(0, WsUtils_1.isWsOpen)(this.webSocket)) {
            this.disconnect();
            throw new DisconnectedError_1.default(this.host);
        }
        const message = TypeSerializer_1.default.stringify(payload);
        try {
            await (0, WsUtils_1.wsSend)(this.webSocket, message);
        }
        catch (err) {
            const error = err;
            if (!(0, WsUtils_1.isWsOpen)(this.webSocket)) {
                this.disconnect();
            }
            const { code } = error;
            if (code === 'EPIPE' && this.isDisconnecting) {
                throw new DisconnectedError_1.default(this.host);
            }
            if (!(error instanceof IPendingWaitEvent_1.CanceledPromiseError)) {
                (0, WsUtils_1.sendWsCloseUnexpectedError)(this.webSocket, error.message);
            }
            throw error;
        }
    }
    disconnect() {
        if (this.isDisconnecting)
            return;
        this.isDisconnecting = true;
        this.connectPromise?.reject(new DisconnectedError_1.default(this.host), true);
        this.connectPromise = null;
        this.emit('disconnected');
        this.events.close('error');
        this.events.endGroup('preConnect');
        const webSocket = this.webSocket;
        this.webSocket = null;
        if (webSocket && webSocket.readyState !== WebSocket.CLOSED) {
            try {
                webSocket.terminate();
            }
            catch (_) {
                // ignore errors terminating
            }
        }
    }
    async connect(timeoutMs) {
        if (!this.connectPromise) {
            const connectPromise = new Resolvable_1.default();
            this.connectPromise = connectPromise;
            this.isDisconnecting = false;
            try {
                await this.hostPromise;
                if (this.connectPromise !== connectPromise)
                    throw new DisconnectedError_1.default(this.host);
                const webSocket = new WebSocket(this.host, {
                    followRedirects: false,
                    maxPayload: this.options.maxResponseBytes ?? 100 * 1024 * 1024,
                    handshakeTimeout: timeoutMs,
                    headers: this.options.authToken
                        ? { authorization: `Bearer ${this.options.authToken}` }
                        : undefined,
                });
                this.events.group('preConnect', this.events.once(webSocket, 'close', (code, reason) => {
                    connectPromise.reject(new Error(`Error connecting to Websocket host -> Unexpected close code ${code} - ${reason}`), true);
                }), this.events.once(webSocket, 'error', err => connectPromise.reject(err, true)));
                this.events.once(webSocket, 'open', () => {
                    this.events.once(webSocket, 'close', this.disconnect);
                    this.events.on(webSocket, 'error', this.disconnect);
                    this.events.endGroup('preConnect');
                    connectPromise.resolve();
                });
                this.webSocket = webSocket;
                this.events.on(webSocket, 'message', this.onMessage);
                await connectPromise;
            }
            catch (error) {
                if (this.connectPromise === connectPromise) {
                    connectPromise.reject(error, true);
                    this.disconnect();
                }
                throw error;
            }
            if (this.connectPromise === connectPromise)
                this.emit('connected');
        }
        else {
            await this.connectPromise;
        }
    }
    onMessage(message) {
        try {
            const payload = TypeSerializer_1.default.parse(message.toString(), 'REMOTE CORE');
            this.emit('message', payload);
        }
        catch (_) {
            // close only the connection that sent an unreadable message
            this.disconnect();
        }
    }
    setHost(host) {
        const url = (0, utils_1.toUrl)(host);
        if (!url)
            throw new Error('No host given for the connection to Core');
        this.host = url.href;
    }
}
exports.default = WsTransportToCore;
//# sourceMappingURL=WsTransportToCore.js.map
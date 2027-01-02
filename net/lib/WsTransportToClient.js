"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const TypeSerializer_1 = __importDefault(require("@stag-org/commons/lib/TypeSerializer"));
const utils_1 = require("@stag-org/commons/lib/utils");
const WsUtils_1 = require("./WsUtils");
class WsTransportToClient extends eventUtils_1.TypedEventEmitter {
    constructor(webSocket, request) {
        super();
        this.webSocket = webSocket;
        this.request = request;
        this.isConnected = true;
        this.events = new EventSubscriber_1.default();
        (0, utils_1.bindFunctions)(this);
        this.events.on(webSocket, 'message', this.onMessage);
        this.events.on(webSocket, 'close', this.onDisconnect.bind(this, null));
        this.events.on(webSocket, 'error', this.onDisconnect);
        this.events.on(webSocket, 'pong', this.onPong);
        this.remoteId = `${request.socket.remoteAddress}:${request.socket.remotePort}`;
        this.lastActivity = Date.now();
        this.keepAlive = setInterval(this.checkAlive, 1000 * 10).unref();
    }
    async send(payload) {
        try {
            let message;
            try {
                message = TypeSerializer_1.default.stringify(payload);
            }
            catch (error) {
                if (payload?.responseId == null)
                    throw error;
                message = TypeSerializer_1.default.stringify({
                    responseId: payload.responseId,
                    data: new Error('Could not serialize the response'),
                });
            }
            await (0, WsUtils_1.wsSend)(this.webSocket, message);
            this.lastActivity = Date.now();
        }
        catch (err) {
            const error = err;
            if (!(0, WsUtils_1.isWsOpen)(this.webSocket)) {
                this.onDisconnect(error);
            }
            if (!(error instanceof IPendingWaitEvent_1.CanceledPromiseError)) {
                (0, WsUtils_1.sendWsCloseUnexpectedError)(this.webSocket, 'Response delivery failed');
            }
            throw error;
        }
    }
    disconnect(fatalError) {
        if (!this.isConnected)
            return;
        if ((0, WsUtils_1.isWsOpen)(this.webSocket)) {
            this.webSocket.close();
        }
        this.onDisconnect(fatalError);
    }
    checkAlive() {
        if (Date.now() - this.lastActivity > 30_000) {
            try {
                this.webSocket.terminate();
            }
            finally {
                this.onDisconnect(new Error('No activity'));
            }
            return;
        }
        this.webSocket.ping();
    }
    onPong() {
        this.lastActivity = Date.now();
    }
    onDisconnect(error) {
        if (!this.isConnected)
            return;
        this.isConnected = false;
        clearInterval(this.keepAlive);
        // The socket can still emit errors while closing.
        this.events.close('error');
        this.emit('disconnected', error);
    }
    onMessage(message) {
        this.lastActivity = Date.now();
        try {
            const payload = TypeSerializer_1.default.parse(message.toString(), 'CLIENT');
            this.emit('message', payload);
        }
        catch (error) {
            // close only the connection that sent an unreadable message
            this.disconnect(error);
        }
    }
}
exports.default = WsTransportToClient;
//# sourceMappingURL=WsTransportToClient.js.map
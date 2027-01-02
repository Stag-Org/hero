"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const { log } = (0, Logger_1.default)(module);
class ConnectionToClient extends eventUtils_1.TypedEventEmitter {
    constructor(transport, apiHandlers) {
        super();
        this.transport = transport;
        this.apiHandlers = apiHandlers;
        this.events = new EventSubscriber_1.default();
        if (transport) {
            // a message that isn't a request fails only itself
            this.events.on(transport, 'message', message => this.handleRequest(message).catch(error => log.error('Error handling a request', { error, sessionId: null })));
            this.events.once(transport, 'disconnected', error => this.disconnect(error));
        }
    }
    disconnect(error) {
        if (this.disconnectPromise)
            return this.disconnectPromise;
        // Install the shared promise before invoking callbacks that may re-enter disconnect.
        this.disconnectPromise = Promise.resolve().then(async () => {
            try {
                this.events.close();
                if (this.transport.disconnect)
                    await this.transport.disconnect();
                else if (this.transport.isConnected)
                    this.transport.emit('disconnected', error);
            }
            finally {
                this.emit('disconnected', error);
            }
        });
        return this.disconnectPromise;
    }
    sendEvent(event) {
        this.emit('event', { event });
        this.sendMessage(event);
    }
    async handleRequest(apiRequest) {
        if (!('messageId' in apiRequest) && !('command' in apiRequest))
            return;
        const { command, messageId } = apiRequest;
        let args = apiRequest.args ?? [];
        if (!Array.isArray(args))
            args = [apiRequest.args];
        if (this.handlerMetadata)
            args = [...args, this.handlerMetadata];
        const startTime = Date.now();
        let data;
        let errorAsData = false;
        try {
            const handler = this.apiHandlers[command];
            if (!handler)
                throw new Error(`Unknown api requested: ${String(command)}`);
            this.emit('request', { request: apiRequest });
            data = await handler(...args);
            errorAsData = data instanceof Error;
        }
        catch (err) {
            const error = err instanceof Error ? err : new Error(String(err));
            error.stack ??= error.message;
            log.error(`Error running api`, { error, sessionId: args[0]?.heroSessionId });
            data = error;
        }
        const response = {
            responseId: messageId,
            ...(errorAsData ? { errorAsData: true } : {}),
            data,
        };
        this.emit('response', {
            request: apiRequest,
            response,
            metadata: { milliseconds: Date.now() - startTime, startTime, messageId },
        });
        this.sendMessage(response);
    }
    sendMessage(message) {
        this.transport.send(message).catch(error => {
            this.emit('send-error', error);
        });
    }
}
exports.default = ConnectionToClient;
//# sourceMappingURL=ConnectionToClient.js.map
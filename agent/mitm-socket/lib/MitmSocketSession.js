"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const BaseIpcHandler_1 = __importDefault(require("./BaseIpcHandler"));
class MitmSocketSession extends BaseIpcHandler_1.default {
    constructor(logger, options) {
        super({ ...options, mode: 'proxy' });
        this.socketsById = new Map();
        this.logger = logger.createChild(module);
    }
    async requestSocket(socket) {
        const id = socket.id;
        this.socketsById.set(id, socket);
        socket.once('close', () => this.socketsById.delete(id));
        await this.waitForConnected;
        try {
            await this.sendIpcMessage({
                id,
                socketPath: socket.socketPath,
                ...socket.connectOpts,
            });
        }
        catch (error) {
            if (this.isClosing) {
                return;
            }
            this.logger.info('MitmSocketSession.requestSocketError', {
                error,
            });
        }
    }
    onMessage(rawMessage) {
        if (this.isClosing)
            return;
        let message;
        try {
            message = JSON.parse(rawMessage);
        }
        catch (error) {
            this.logger.warn('MitmSocketSession.unprocessableMessage', { error });
            return;
        }
        if (this.options.debug) {
            this.logger.info('MitmSocketSession.onMessage', {
                ...message,
            });
        }
        if (!message?.id)
            return;
        const socket = this.socketsById.get(message.id);
        if (!socket)
            return;
        try {
            socket.onMessage(message);
        }
        catch (error) {
            // only this socket's connection is affected
            this.logger.warn('MitmSocketSession.socketMessageError', { error, socketId: socket.id });
            socket.close();
        }
    }
    beforeExit() {
        for (const socket of this.socketsById.values()) {
            socket.onExit();
        }
        this.socketsById.clear();
    }
}
exports.default = MitmSocketSession;
//# sourceMappingURL=MitmSocketSession.js.map
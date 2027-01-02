"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
class WebsocketMessages extends eventUtils_1.TypedEventEmitter {
    constructor(logger) {
        super();
        this.websocketMessages = [];
        this.websocketListeners = {};
        this.pending = [];
        this.pendingBytes = 0;
        this.messageIdCounter = 0;
        this.logger = logger.createChild(module);
    }
    cleanup() {
        for (const frame of this.pending)
            clearTimeout(frame.timer);
        this.pending = [];
        this.pendingBytes = 0;
        this.websocketListeners = {};
        this.websocketMessages.length = 0;
    }
    getMessages(resourceId) {
        const messages = [];
        for (const message of this.websocketMessages) {
            if (message.resourceId === resourceId) {
                messages.push(message);
            }
        }
        return messages;
    }
    listen(resourceId, listenerFn) {
        if (!this.websocketListeners[resourceId]) {
            this.websocketListeners[resourceId] = [];
        }
        this.websocketListeners[resourceId].push(listenerFn);
        // push all existing
        for (const message of this.websocketMessages) {
            if (message.resourceId === resourceId) {
                listenerFn(message);
            }
        }
    }
    unlisten(resourceId, listenerFn) {
        const listeners = this.websocketListeners[resourceId];
        if (!listeners)
            return;
        const idx = listeners.indexOf(listenerFn);
        if (idx >= 0)
            listeners.splice(idx, 1);
    }
    onUpgrade(browserRequestId, resourceId) {
        const frames = this.pending.filter(frame => frame.event.browserRequestId === browserRequestId);
        for (const frame of frames)
            this.removePending(frame.event);
        for (const frame of frames)
            this.record({ ...frame.event, resourceId }, true);
    }
    removePending(event) {
        const index = this.pending.findIndex(item => item.event === event);
        if (index < 0)
            return;
        const [frame] = this.pending.splice(index, 1);
        clearTimeout(frame.timer);
        this.pendingBytes -= frame.bytes;
    }
    record(event, isMitmEnabled) {
        if (event.resourceId === undefined && isMitmEnabled) {
            if (!event.browserRequestId)
                return;
            // The browser may deliver data before the upgrade reaches the resource index.
            // Bound orphaned data across the entire browser context.
            const bytes = Buffer.byteLength(event.message);
            if (this.pending.length >= 256 || this.pendingBytes + bytes > 4 * 1024 * 1024) {
                this.logger.warn('WebsocketMessages.PendingLimit', { bytes });
                return;
            }
            const timer = setTimeout(() => this.removePending(event), 30000).unref();
            this.pending.push({ event, bytes, timer });
            this.pendingBytes += bytes;
            return;
        }
        const { resourceId, isFromServer, message, timestamp } = event;
        const resourceMessage = {
            resourceId,
            message,
            messageId: (this.messageIdCounter += 1),
            source: isFromServer ? 'server' : 'client',
            timestamp,
        };
        this.websocketMessages.push(resourceMessage);
        this.emit('new', { lastCommandId: event.lastCommandId, message: resourceMessage });
        const listeners = this.websocketListeners[resourceMessage.resourceId];
        if (listeners) {
            for (const listener of listeners) {
                listener(resourceMessage);
            }
        }
        return resourceMessage;
    }
}
exports.default = WebsocketMessages;
//# sourceMappingURL=WebsocketMessages.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const events_1 = require("events");
/**
 * A minimal DevTools client over Chrome's --remote-debugging-pipe (messages end with a NUL byte). Used only to
 * drive the control browser through pages that need clicks.
 */
class CdpPipe extends events_1.EventEmitter {
    constructor(writer, reader) {
        super();
        this.writer = writer;
        this.lastId = 0;
        this.pending = new Map();
        this.buffer = '';
        this.isClosed = false;
        reader.setEncoding('utf8');
        reader.on('data', (chunk) => this.onData(chunk));
        reader.on('close', () => this.onClose());
        reader.on('error', () => this.onClose());
        writer.on('error', () => this.onClose());
    }
    send(method, params = {}, sessionId) {
        if (this.isClosed)
            return Promise.reject(new Error(`${method}: the control browser closed`));
        this.lastId += 1;
        const id = this.lastId;
        const message = JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) });
        return new Promise((resolve, reject) => {
            this.pending.set(id, {
                resolve,
                reject: error => reject(new Error(`${method}: ${error.message}`)),
            });
            this.writer.write(`${message}\0`);
        });
    }
    /**
     * Resolves with the first event that matches, or rejects after timeoutMs.
     */
    waitForEvent(method, sessionId, timeoutMs, filter = () => true) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.off(method, listener);
                reject(new Error(`timed out after ${timeoutMs}ms waiting for ${method}`));
            }, timeoutMs);
            const listener = (params, eventSessionId) => {
                if (eventSessionId !== sessionId || !filter(params))
                    return;
                clearTimeout(timer);
                this.off(method, listener);
                resolve(params);
            };
            this.on(method, listener);
        });
    }
    onData(chunk) {
        this.buffer += chunk;
        let end = this.buffer.indexOf('\0');
        while (end >= 0) {
            const raw = this.buffer.slice(0, end);
            this.buffer = this.buffer.slice(end + 1);
            end = this.buffer.indexOf('\0');
            const message = JSON.parse(raw);
            if (message.id) {
                const pending = this.pending.get(message.id);
                this.pending.delete(message.id);
                if (message.error)
                    pending?.reject(new Error(message.error.message));
                else
                    pending?.resolve(message.result);
            }
            else if (message.method) {
                this.emit(message.method, message.params, message.sessionId);
            }
        }
    }
    onClose() {
        if (this.isClosed)
            return;
        this.isClosed = true;
        for (const pending of this.pending.values()) {
            pending.reject(new Error('the control browser closed'));
        }
        this.pending.clear();
    }
}
exports.default = CdpPipe;
//# sourceMappingURL=CdpPipe.js.map
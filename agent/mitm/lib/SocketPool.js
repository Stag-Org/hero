"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const Queue_1 = __importDefault(require("@stag-org/commons/lib/Queue"));
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
class SocketPool {
    get pooled() {
        return this.counted.size;
    }
    hasSession(socket) {
        return this.registered.has(socket);
    }
    constructor(origin, maxConnections, session) {
        this.maxConnections = maxConnections;
        this.session = session;
        this.isClosing = false;
        this.events = new EventSubscriber_1.default();
        this.all = new Set();
        this.counted = new Set();
        this.registered = new WeakSet();
        this.free = new Set();
        this.pending = [];
        this.http2Sessions = [];
        this.logger = session.logger.createChild(module, { origin });
        this.queue = new Queue_1.default('SOCKET TO ORIGIN');
    }
    freeSocket(socket) {
        if (this.isClosing || socket.isClosing || socket.receivedEOF || this.registered.has(socket))
            return;
        this.free.add(socket);
        const pending = this.pending.shift();
        if (pending) {
            pending.resolve();
        }
    }
    async isHttp2(isWebsocket, createSocket) {
        if (isWebsocket)
            return false;
        if (this.alpn)
            return this.alpn === 'h2';
        if (this.queue.isActive) {
            const alpn = await this.queue.run(() => Promise.resolve(this.alpn));
            if (alpn)
                return alpn === 'h2';
        }
        try {
            const socket = await this.getSocket(isWebsocket, createSocket);
            this.freeSocket(socket);
            return socket.isHttp2();
        }
        catch (err) {
            if (this.session.isClosing)
                return false;
            throw err;
        }
    }
    getSocket(isWebsocket, createSocket) {
        if (this.isClosing)
            return Promise.reject(new IPendingWaitEvent_1.CanceledPromiseError('Socket pool closed'));
        // A queued HTTP request can wait indefinitely for a free connection.
        // Upgrades own a dedicated socket and consume no HTTP slot.
        if (isWebsocket)
            return this.openSocket(createSocket, true);
        return this.queue.run(async () => {
            const http2Session = this.getHttp2Session();
            if (http2Session) {
                return Promise.resolve(http2Session.mitmSocket);
            }
            if (this.pooled >= this.maxConnections && (this.pending.length || this.free.size === 0)) {
                const pending = new Resolvable_1.default();
                this.pending.push(pending);
                await pending.promise;
            }
            for (const socket of this.free) {
                this.free.delete(socket);
                if (!socket.receivedEOF && !socket.isClosing)
                    return socket;
                socket.close();
            }
            return this.openSocket(createSocket, false);
        });
    }
    async openSocket(createSocket, isWebsocket) {
        const socket = await createSocket();
        if (this.isClosing || socket.isClosing) {
            socket.close();
            throw new IPendingWaitEvent_1.CanceledPromiseError('Socket closed during setup');
        }
        this.events.once(socket, 'close', this.onSocketClosed.bind(this, socket));
        this.all.add(socket);
        if (!isWebsocket) {
            this.alpn = socket.alpn;
            if (!socket.isHttp2())
                this.counted.add(socket);
        }
        return socket;
    }
    close() {
        this.isClosing = true;
        this.queue.willStop();
        for (const pending of this.pending) {
            pending.reject(new IPendingWaitEvent_1.CanceledPromiseError('Shutting down socket pool'), true);
        }
        this.pending.length = 0;
        for (const session of [...this.http2Sessions]) {
            try {
                session.mitmSocket.close();
                session.client.destroy();
                session.client.unref();
                session.binding.events.close();
                if (!session.client.socket.destroyed)
                    session.client.socket.destroy();
                session.client.close();
            }
            catch {
                // don't need to log closing sessions
            }
        }
        this.http2Sessions.length = 0;
        for (const socket of this.all) {
            socket.close();
        }
        this.events.close();
        this.all.clear();
        this.free.clear();
        this.counted.clear();
        this.queue.stop(new IPendingWaitEvent_1.CanceledPromiseError('Shutting down socket pool'));
    }
    getHttp2Session() {
        return this.http2Sessions.find(s => !s.client.closed &&
            !s.client.destroyed &&
            !s.draining &&
            !s.mitmSocket.receivedEOF &&
            !s.mitmSocket.isClosing);
    }
    registerHttp2Session(client, mitmSocket, binding) {
        if (this.http2Sessions.some(x => x.client === client))
            return;
        this.free.delete(mitmSocket);
        const events = new EventSubscriber_1.default();
        const entry = { mitmSocket, client, binding, events };
        this.registered.add(mitmSocket);
        this.http2Sessions.push(entry);
        events.once(client, 'close', () => this.closeHttp2Session(entry));
        events.once(mitmSocket, 'close', () => this.closeHttp2Session(entry));
        events.on(client, 'goaway', code => {
            if (code !== 0)
                return this.closeHttp2Session(entry);
            entry.draining = true;
            client.close();
        });
    }
    onSocketClosed(socket) {
        this.logger.stats('Socket closed');
        this.session.emit('socket-close', { socket });
        this.free.delete(socket);
        this.all.delete(socket);
        if (!this.counted.delete(socket) || this.session.isClosing)
            return;
        if (this.pooled < this.maxConnections)
            this.pending.shift()?.resolve();
    }
    closeHttp2Session(session) {
        const idx = this.http2Sessions.indexOf(session);
        if (idx < 0)
            return;
        this.http2Sessions.splice(idx, 1);
        session.events.close();
        const { mitmSocket, client } = session;
        this.free.delete(mitmSocket);
        client.close();
        mitmSocket.close();
    }
}
exports.default = SocketPool;
//# sourceMappingURL=SocketPool.js.map
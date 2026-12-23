"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const stream_1 = require("stream");
// Node's http2 module hides most of what a client puts in its frames: since Node 22.23/24.2 it no
// longer reports the priority fields of a HEADERS frame (DEP0194), and it never shows the order of
// the opening frames. This tap sits between the TLS socket and Node's http2 session, passes every
// byte through unchanged, and reads the client's frame headers on the way.
const clientPreface = Buffer.from('PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n');
const frameTypes = [
    'DATA',
    'HEADERS',
    'PRIORITY',
    'RST_STREAM',
    'SETTINGS',
    'PUSH_PROMISE',
    'PING',
    'GOAWAY',
    'WINDOW_UPDATE',
    'CONTINUATION',
];
const Flags = {
    ACK: 0x1,
    PADDED: 0x8,
    PRIORITY: 0x20,
};
// The frames at the start of a connection are kept, in order, up to the client's SETTINGS ACK (at
// most this many). Chrome sends SETTINGS, WINDOW_UPDATE, HEADERS, then the ACK.
const maxOpeningFrames = 6;
// Browsers send a handful of PRIORITY frames, if any: a connection keeps at most this many
const maxPriorityFrames = 64;
// HEADERS frames not yet read by the session's 'stream' listener, at most
const maxUnreadHeadersFrames = 256;
class Http2FrameTap extends stream_1.Duplex {
    constructor(socket) {
        super({ allowHalfOpen: true });
        this.socket = socket;
        // eg, "SETTINGS", "WINDOW_UPDATE", "HEADERS:1", "SETTINGS(ACK)"
        this.openingFrames = [];
        // standalone PRIORITY frames (Chrome 158 sends none)
        this.priorityFrames = [];
        this.hasOpeningFrames = false;
        this.headersByStreamId = new Map();
        this.pending = Buffer.alloc(0);
        this.hasPreface = false;
        this.isParsing = true;
        socket.on('data', (chunk) => {
            this.observe(chunk);
            if (!this.push(chunk))
                socket.pause();
        });
        socket.on('end', () => this.push(null));
        socket.on('close', () => this.destroy());
        socket.on('error', error => this.destroy(error));
    }
    // The first HEADERS frame of a stream (trailers are not recorded). Each is read once.
    getHeadersFrame(streamId) {
        const frame = this.headersByStreamId.get(streamId);
        this.headersByStreamId.delete(streamId);
        return frame;
    }
    _read() {
        this.socket.resume();
    }
    _write(chunk, encoding, callback) {
        this.socket.write(chunk, encoding, callback);
    }
    _final(callback) {
        this.socket.end(callback);
    }
    _destroy(error, callback) {
        this.socket.destroy(error ?? undefined);
        this.pending = Buffer.alloc(0);
        callback(error ?? undefined);
    }
    observe(chunk) {
        if (!this.isParsing)
            return;
        this.pending = this.pending.length ? Buffer.concat([this.pending, chunk]) : chunk;
        if (!this.hasPreface) {
            if (this.pending.length < clientPreface.length)
                return;
            if (!this.pending.subarray(0, clientPreface.length).equals(clientPreface)) {
                // not HTTP/2: leave it to the session to reject
                this.stopParsing();
                return;
            }
            this.hasPreface = true;
            this.pending = this.pending.subarray(clientPreface.length);
        }
        while (this.pending.length >= 9) {
            const length = this.pending.readUIntBE(0, 3);
            if (this.pending.length < 9 + length)
                break;
            const type = this.pending[3];
            const flags = this.pending[4];
            const streamId = this.pending.readUInt32BE(5) & 0x7fffffff;
            const payload = this.pending.subarray(9, 9 + length);
            this.pending = this.pending.subarray(9 + length);
            this.onFrame(type, flags, streamId, payload);
        }
        // don't keep a reference into a large chunk
        if (this.pending.length)
            this.pending = Buffer.from(this.pending);
    }
    onFrame(type, flags, streamId, payload) {
        if (!this.hasOpeningFrames) {
            let name = frameTypes[type] ?? `UNKNOWN_${type}`;
            const isAck = (type === 4 || type === 6) && (flags & Flags.ACK) !== 0;
            if (isAck)
                name += '(ACK)';
            if (streamId)
                name += `:${streamId}`;
            this.openingFrames.push(name);
            if ((isAck && type === 4) || this.openingFrames.length >= maxOpeningFrames) {
                this.hasOpeningFrames = true;
            }
        }
        if (type === 4 && streamId === 0 && !(flags & Flags.ACK) && !this.settings) {
            this.settings = [];
            for (let offset = 0; offset + 6 <= payload.length; offset += 6) {
                this.settings.push([payload.readUInt16BE(offset), payload.readUInt32BE(offset + 2)]);
            }
        }
        else if (type === 8 &&
            streamId === 0 &&
            payload.length >= 4 &&
            this.connectionWindowIncrement === undefined) {
            this.connectionWindowIncrement = payload.readUInt32BE(0) & 0x7fffffff;
        }
        if (type === 1 && !this.headersByStreamId.has(streamId)) {
            const frame = { flags };
            if (flags & Flags.PRIORITY) {
                const offset = flags & Flags.PADDED ? 1 : 0;
                if (payload.length >= offset + 5)
                    frame.priority = readPriority(payload, offset);
            }
            this.headersByStreamId.set(streamId, frame);
            // a stream Node didn't open is never read: drop the oldest
            if (this.headersByStreamId.size > maxUnreadHeadersFrames) {
                this.headersByStreamId.delete(this.headersByStreamId.keys().next().value);
            }
        }
        else if (type === 2 &&
            payload.length >= 5 &&
            this.priorityFrames.length < maxPriorityFrames) {
            this.priorityFrames.push({ streamId, ...readPriority(payload, 0) });
        }
    }
    stopParsing() {
        this.isParsing = false;
        this.pending = Buffer.alloc(0);
    }
}
exports.default = Http2FrameTap;
function readPriority(payload, offset) {
    const dependencyWord = payload.readUInt32BE(offset);
    return {
        exclusive: (dependencyWord & 0x80000000) !== 0,
        dependency: dependencyWord & 0x7fffffff,
        // the frame carries weight - 1 (RFC 7540 section 6.2)
        weight: payload[offset + 4] + 1,
    };
}
//# sourceMappingURL=Http2FrameTap.js.map
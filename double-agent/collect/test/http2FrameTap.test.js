"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const stream_1 = require("stream");
const Http2FrameTap_1 = require("../servers/Http2FrameTap");
function frame(type, flags, streamId, payload) {
    const header = Buffer.alloc(9);
    header.writeUIntBE(payload.length, 0, 3);
    header[3] = type;
    header[4] = flags;
    header.writeUInt32BE(streamId, 5);
    return Buffer.concat([header, payload]);
}
test('reads the client’s SETTINGS and connection WINDOW_UPDATE', async () => {
    const socket = new stream_1.PassThrough();
    const tap = new Http2FrameTap_1.default(socket);
    tap.resume();
    const settings = Buffer.alloc(24);
    [
        [1, 65536],
        [2, 0],
        [4, 6291456],
        [6, 262144],
    ].forEach(([id, value], i) => {
        settings.writeUInt16BE(id, i * 6);
        settings.writeUInt32BE(value, i * 6 + 2);
    });
    const increment = Buffer.alloc(4);
    increment.writeUInt32BE(15663105);
    const bytes = Buffer.concat([
        Buffer.from('PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n'),
        frame(4, 0, 0, settings),
        frame(8, 0, 0, increment),
        frame(4, 1, 0, Buffer.alloc(0)),
    ]);
    // in two pieces, split inside a frame
    socket.write(bytes.subarray(0, 30));
    socket.write(bytes.subarray(30));
    await new Promise(setImmediate);
    expect(tap.settings).toEqual([
        [1, 65536],
        [2, 0],
        [4, 6291456],
        [6, 262144],
    ]);
    expect(tap.connectionWindowIncrement).toBe(15663105);
    expect(tap.openingFrames).toEqual(['SETTINGS', 'WINDOW_UPDATE', 'SETTINGS(ACK)']);
    tap.destroy();
});
//# sourceMappingURL=http2FrameTap.test.js.map
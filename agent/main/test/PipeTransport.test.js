"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Resolvable_1 = require("@stag-org/commons/lib/Resolvable");
const PipeTransport_1 = require("../lib/PipeTransport");
test('keeps a UTF-8 character that is split across pipe chunks (#198)', () => {
    const messages = [];
    const transport = {
        connectedPromise: new Resolvable_1.default(),
        pendingMessage: '',
        pendingChunks: [],
        emit: (message) => messages.push(message),
    };
    const onData = PipeTransport_1.PipeTransport.prototype.onData;
    const first = JSON.stringify({ id: 1, result: { value: 'héllo — 日本' } });
    const second = JSON.stringify({ id: 2, result: { value: '✓' } });
    const bytes = Buffer.concat([
        Buffer.from(first),
        Buffer.from([0]),
        Buffer.from(second),
        Buffer.from([0]),
    ]);
    // split inside "日" (3 bytes) and inside "✓"
    const splitA = Buffer.from(first).indexOf(Buffer.from('日')) + 1;
    const splitB = Buffer.from(first).length + 1 + Buffer.from(second).indexOf(Buffer.from('✓')) + 2;
    onData.call(transport, bytes.subarray(0, splitA));
    onData.call(transport, bytes.subarray(splitA, splitB));
    onData.call(transport, bytes.subarray(splitB));
    expect(messages).toEqual([first, second]);
});
//# sourceMappingURL=PipeTransport.test.js.map
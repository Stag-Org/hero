"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const v8 = require("v8");
const vm = require("vm");
const HeadersHandler_1 = require("../handlers/HeadersHandler");
const Utils_1 = require("../lib/Utils");
function collectGarbage() {
    if (!global.gc)
        v8.setFlagsFromString('--expose-gc');
    const gc = (global.gc ?? vm.runInNewContext('gc'));
    gc();
    gc();
}
test('lower-cases header names, including names like Object.prototype keys', () => {
    expect((0, Utils_1.toLowerCase)('Content-Type')).toBe('content-type');
    expect((0, Utils_1.toLowerCase)('x-already-lower')).toBe('x-already-lower');
    expect((0, Utils_1.toLowerCase)('Constructor')).toBe('constructor');
    expect((0, Utils_1.toLowerCase)('__proto__')).toBe('__proto__');
    const headers = (0, Utils_1.parseRawHeaders)(['__proto__', 'a', 'Constructor', 'b', 'Set-Cookie', 'c']);
    expect(headers.__proto__).toBe('a');
    expect(headers.Constructor).toBe('b');
    expect(headers['Set-Cookie']).toEqual(['c']);
});
test('keeps no memory for the response header names it has read', () => {
    const ctx = {};
    const readResponseHeaders = (count, offset) => {
        const name = Buffer.alloc(8 * 1024, 'X');
        for (let i = 0; i < count; i += 1) {
            // a new, long name each time, as a website can send
            name.write(`Y${offset + i}-`, 0, 'latin1');
            HeadersHandler_1.default.cleanResponseHeaders(ctx, (0, Utils_1.parseRawHeaders)([name.toString('latin1'), '1']));
        }
    };
    readResponseHeaders(10, 0);
    collectGarbage();
    const before = process.memoryUsage().heapUsed;
    readResponseHeaders(9e3, 10);
    collectGarbage();
    const retainedMb = (process.memoryUsage().heapUsed - before) / 1024 / 1024;
    // the names alone are over 70 MB
    expect(retainedMb).toBeLessThan(16);
});
//# sourceMappingURL=Utils.test.js.map
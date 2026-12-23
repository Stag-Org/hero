"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseRawHeaders = parseRawHeaders;
exports.toLowerCase = toLowerCase;
exports.waitForDrain = waitForDrain;
/**
 * Headers by name. The object has no prototype: a header named `constructor` or `__proto__` is a header like any
 * other, not Object.prototype's (#180).
 */
function parseRawHeaders(rawHeaders) {
    const headers = Object.create(null);
    for (let i = 0; i < rawHeaders.length; i += 2) {
        const key = rawHeaders[i];
        const value = rawHeaders[i + 1];
        const existing = headers[key];
        if (existing !== undefined || toLowerCase(key) === 'set-cookie') {
            if (Array.isArray(existing)) {
                existing.push(value);
            }
            else if (existing !== undefined) {
                headers[key] = [existing, value];
            }
            else {
                headers[key] = [value];
            }
        }
        else {
            headers[key] = value;
        }
    }
    return headers;
}
/**
 * A header name in lower case. Nothing is cached: names come from websites, so a cache would keep every name a
 * website sends (however long). Lower-casing a name is cheap, and one already in lower case comes back as the same
 * string.
 */
function toLowerCase(header) {
    return header.toLowerCase();
}
/**
 * Resolves once a stream whose write() returned false can take more, or once it closes or fails (the stream's own
 * error listeners handle the error). Waiting here before writing more reads a body only as fast as the other side
 * takes it, instead of buffering the rest in memory.
 */
function waitForDrain(stream) {
    const { destroyed, closed } = stream;
    if (destroyed || closed)
        return Promise.resolve();
    return new Promise(resolve => {
        const done = () => {
            stream.off('drain', done);
            stream.off('close', done);
            stream.off('error', done);
            resolve();
        };
        stream.on('drain', done);
        stream.on('close', done);
        stream.on('error', done);
    });
}
//# sourceMappingURL=Utils.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseRawHeaders = parseRawHeaders;
exports.toLowerCase = toLowerCase;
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
// lower-cased header names: a Map, so 'constructor' isn't Object.prototype's (#180), and bounded, since names come
// from websites
const lowerCaseMap = new Map();
function toLowerCase(header) {
    let lower = lowerCaseMap.get(header);
    if (lower === undefined) {
        lower = header.toLowerCase();
        if (lowerCaseMap.size >= 10_000)
            lowerCaseMap.clear();
        lowerCaseMap.set(header, lower);
    }
    return lower;
}
//# sourceMappingURL=Utils.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSessionToken = createSessionToken;
exports.hashSessionToken = hashSessionToken;
exports.isSessionTokenMatch = isSessionTokenMatch;
const crypto_1 = require("crypto");
/**
 * A session token is returned only to the connection that created a session. Another connection must present it
 * to resume the session or read its data. Core stores only a hash of it.
 */
function createSessionToken() {
    return (0, crypto_1.randomBytes)(24).toString('base64url');
}
function hashSessionToken(token) {
    return (0, crypto_1.createHash)('sha256').update(token).digest('hex');
}
function isSessionTokenMatch(token, expectedHash) {
    if (typeof token !== 'string' || !token || typeof expectedHash !== 'string' || !expectedHash) {
        return false;
    }
    const actual = Buffer.from(hashSessionToken(token), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    return actual.length === expected.length && (0, crypto_1.timingSafeEqual)(actual, expected);
}
//# sourceMappingURL=SessionTokens.js.map
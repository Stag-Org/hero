"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.greaseCodes = void 0;
exports.isGreaseValue = isGreaseValue;
// GREASE (RFC 8701) code points: 0x0a0a, 0x1a1a ... 0xfafa. Clients send random ones so servers stay tolerant of
// unknown values.
exports.greaseCodes = [
    0x0a0a, 0x1a1a, 0x2a2a, 0x3a3a, 0x4a4a, 0x5a5a, 0x6a6a, 0x7a7a, 0x8a8a, 0x9a9a, 0xaaaa, 0xbaba,
    0xcaca, 0xdada, 0xeaea, 0xfafa,
];
function isGreaseValue(value) {
    return exports.greaseCodes.includes(value);
}
//# sourceMappingURL=grease.js.map
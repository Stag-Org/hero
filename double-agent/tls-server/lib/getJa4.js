"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = getJa4;
const crypto_1 = require("crypto");
const grease_1 = require("./grease");
const versionCodes = {
    0x0304: '13',
    0x0303: '12',
    0x0302: '11',
    0x0301: '10',
    0x0300: 's3',
    0x0200: 's2',
    0x0100: 's1',
};
/**
 * JA4, the ClientHello fingerprint most bot-detection vendors log (FoxIO, https://github.com/FoxIO-LLC/ja4, see
 * technical_details/JA4.md), for a ClientHello sent over TCP. Unlike JA3 it sorts ciphers and extensions, so Chrome's
 * shuffled extension order gives the same value on every connection. GREASE values are left out everywhere.
 */
function getJa4(fields) {
    const ciphers = fields.ciphers.filter(x => !(0, grease_1.isGreaseValue)(x));
    const extensions = fields.extensions.map(x => x.decimal).filter(x => !(0, grease_1.isGreaseValue)(x));
    const versions = fields.supportedVersions.filter(x => !(0, grease_1.isGreaseValue)(x));
    const version = versions.length ? Math.max(...versions) : fields.legacyVersion;
    const a = [
        't',
        versionCodes[version] ?? '00',
        fields.hasServerName || extensions.includes(0) ? 'd' : 'i',
        count(ciphers.length),
        count(extensions.length),
        alpnCode(fields.alpn[0]),
    ].join('');
    const b = ciphers.length ? hash12(ciphers.map(hex4).sort().join(',')) : '000000000000';
    const hashedExtensions = extensions
        .filter(x => x !== 0x0000 && x !== 0x0010)
        .map(hex4)
        .sort()
        .join(',');
    const signatureAlgorithms = fields.signatureAlgorithms
        .filter(x => !(0, grease_1.isGreaseValue)(x))
        .map(hex4)
        .join(',');
    const c = hashedExtensions
        ? hash12(signatureAlgorithms ? `${hashedExtensions}_${signatureAlgorithms}` : hashedExtensions)
        : '000000000000';
    return `${a}_${b}_${c}`;
}
function count(value) {
    return String(Math.min(value, 99)).padStart(2, '0');
}
function hex4(value) {
    return value.toString(16).padStart(4, '0');
}
function hash12(value) {
    return (0, crypto_1.createHash)('sha256').update(value).digest('hex').slice(0, 12);
}
function alpnCode(protocol) {
    if (!protocol)
        return '00';
    const first = protocol.charCodeAt(0);
    const last = protocol.charCodeAt(protocol.length - 1);
    if (isAlphanumeric(first) && isAlphanumeric(last))
        return `${protocol[0]}${protocol[protocol.length - 1]}`;
    const hex = Buffer.from(protocol, 'latin1').toString('hex');
    return `${hex[0]}${hex[hex.length - 1]}`;
}
function isAlphanumeric(code) {
    return ((code >= 0x30 && code <= 0x39) ||
        (code >= 0x41 && code <= 0x5a) ||
        (code >= 0x61 && code <= 0x7a));
}
//# sourceMappingURL=getJa4.js.map
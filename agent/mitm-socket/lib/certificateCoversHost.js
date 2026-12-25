"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = certificateCoversHost;
const net = __importStar(require("net"));
/**
 * Whether a certificate valid for `names` (its DNS names and IP addresses) is valid for `hostname`.
 * A wildcard name (`*.example.com`) covers exactly one label in its place, as in Chrome.
 */
function certificateCoversHost(names, hostname) {
    if (!names?.length || !hostname)
        return false;
    const host = normalize(hostname);
    if (!host)
        return false;
    if (net.isIP(host)) {
        const hostIp = normalizeIp(host);
        return names.some(name => net.isIP(name) && normalizeIp(name) === hostIp);
    }
    const hostLabels = host.split('.');
    for (const rawName of names) {
        const name = normalize(rawName);
        if (!name || net.isIP(name))
            continue;
        if (name === host)
            return true;
        if (!name.startsWith('*.'))
            continue;
        const nameLabels = name.split('.');
        // "*.com" style names, or a wildcard that would need to cover more or fewer than one label
        if (nameLabels.length < 3 || nameLabels.length !== hostLabels.length)
            continue;
        if (!hostLabels[0])
            continue;
        if (nameLabels.slice(1).join('.') === hostLabels.slice(1).join('.'))
            return true;
    }
    return false;
}
function normalize(hostname) {
    let host = hostname.trim().toLowerCase();
    if (host.startsWith('[') && host.endsWith(']'))
        host = host.slice(1, -1);
    if (host.endsWith('.'))
        host = host.slice(0, -1);
    return host;
}
function normalizeIp(ip) {
    if (net.isIPv4(ip))
        return ip;
    // expand IPv6 so "::1" and "0:0:0:0:0:0:0:1" compare equal
    return new net.SocketAddress({ address: ip, family: 'ipv6' }).address;
}
//# sourceMappingURL=certificateCoversHost.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = certificateCoversHost;
const net = require("net");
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
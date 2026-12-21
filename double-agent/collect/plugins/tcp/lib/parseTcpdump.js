"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseIpHeader = parseIpHeader;
exports.parseSynLine = parseSynLine;
exports.createTcpdumpParser = createTcpdumpParser;
const optionKinds = {
    eol: 0,
    nop: 1,
    mss: 2,
    wscale: 3,
    sackOK: 4,
    sack: 5,
    TS: 8,
    tfo: 34,
};
function parseIpHeader(line) {
    const v4 = line.match(/^\S+ IP \(.*?\bttl (\d+),.*?\blength \d+\)\s*(.*)$/);
    if (v4)
        return { ipVersion: 4, ttl: Number(v4[1]), rest: v4[2] };
    const v6 = line.match(/^\S+ IP6 \(.*?\bhlim (\d+),.*?\bpayload length: \d+\)\s*(.*)$/);
    if (v6)
        return { ipVersion: 6, ttl: Number(v6[1]), rest: v6[2] };
    return null;
}
function parseSynLine(line, ipHeader) {
    // a SYN without ACK ("." in tcpdump's flags): [S], or [SEW] (and the AccECN bit) when the client asks for ECN
    const match = line.match(/^\s*(\S+) > \S+: Flags \[S([A-Za-z]*)\],.*\bwin (\d+)(?:, options \[([^\]]*)\])?/);
    if (!match)
        return null;
    // tcpdump writes "address.port"; DoubleAgent keys requests by "address:port"
    const [, sourceDotPort, otherFlags, win, optionList = ''] = match;
    const lastDot = sourceDotPort.lastIndexOf('.');
    const source = `${sourceDotPort.slice(0, lastDot)}:${sourceDotPort.slice(lastDot + 1)}`;
    const options = [];
    let mss;
    let windowScale;
    for (const option of optionList.split(',').filter(Boolean)) {
        const [name, value] = option.trim().split(' ');
        options.push(name);
        if (name === 'mss')
            mss = Number(value);
        if (name === 'wscale')
            windowScale = Number(value);
    }
    const windowSize = Number(win);
    const kinds = options.map(x => optionKinds[x] ?? x).join('-');
    return {
        source,
        ipVersion: ipHeader.ipVersion,
        // the initial TTL, before the hops on the way: 64, 128 or 255
        ttl: 2 ** Math.ceil(Math.log2(ipHeader.ttl)),
        windowSize,
        options,
        mss,
        windowScale,
        ecn: /[EW]/.test(otherFlags),
        ja4t: `${windowSize}_${kinds || '00'}_${mss ?? '00'}_${windowScale ?? '00'}`,
    };
}
/**
 * Feeds tcpdump's output line by line and calls onSyn for each client SYN (not SYN-ACK).
 */
function createTcpdumpParser(onSyn) {
    let ipHeader = null;
    return (line) => {
        const header = parseIpHeader(line);
        if (header) {
            if (header.rest) {
                ipHeader = null;
                const syn = parseSynLine(header.rest, header);
                if (syn)
                    onSyn(syn);
            }
            else {
                ipHeader = header;
            }
            return;
        }
        if (!ipHeader)
            return;
        const syn = parseSynLine(line, ipHeader);
        ipHeader = null;
        if (syn)
            onSyn(syn);
    };
}
//# sourceMappingURL=parseTcpdump.js.map
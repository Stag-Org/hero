"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseCandidate = parseCandidate;
exports.addressKind = addressKind;
exports.addressOf = addressOf;
exports.compareCandidates = compareCandidates;
/**
 * Reads an ICE candidate line, eg
 * "candidate:842163049 1 udp 1677729535 203.0.113.5 54321 typ srflx raddr 0.0.0.0 rport 0 generation 0"
 */
function parseCandidate(line) {
    const parts = String(line ?? '')
        .replace(/^a=/, '')
        .trim()
        .split(/\s+/);
    if (!parts[0]?.startsWith('candidate:') || parts[6] !== 'typ')
        return null;
    return {
        protocol: parts[2].toLowerCase(),
        address: parts[4],
        port: Number(parts[5]),
        type: parts[7],
    };
}
function addressKind(address) {
    if (address.endsWith('.local'))
        return 'mdns';
    if (address.includes(':'))
        return 'ipv6';
    return 'ipv4';
}
// "1.2.3.4:5678", "::ffff:1.2.3.4:5678" or "2001:db8::1:5678" -> the address
function addressOf(addressAndPort) {
    const address = addressAndPort.slice(0, addressAndPort.lastIndexOf(':'));
    return address.replace(/^::ffff:/, '');
}
function compareCandidates(candidateLines, connectionAddress, stunSourceByPort) {
    const candidates = candidateLines.map(parseCandidate).filter(Boolean);
    const hostCandidates = [
        ...new Set(candidates.filter(x => x.type === 'host').map(x => addressKind(x.address))),
    ].sort();
    const connectionKind = addressKind(connectionAddress);
    const reflexive = candidates.filter(x => x.type === 'srflx' && x.protocol === 'udp');
    const sameFamily = reflexive.filter(x => addressKind(x.address) === connectionKind);
    let publicAddress = 'none';
    if (sameFamily.length) {
        publicAddress = sameFamily.every(x => x.address === connectionAddress)
            ? 'matches-connection'
            : 'differs-from-connection';
    }
    let stunServerAddress = 'not-seen';
    for (const candidate of reflexive) {
        const seen = stunSourceByPort(candidate.port);
        if (!seen)
            continue;
        if (seen !== candidate.address) {
            stunServerAddress = 'differs-from-candidate';
            break;
        }
        stunServerAddress = 'matches-candidate';
    }
    return { hostCandidates, publicAddress, stunServerAddress };
}
//# sourceMappingURL=parseCandidate.js.map
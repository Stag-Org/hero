export interface ICandidate {
    protocol: string;
    address: string;
    port: number;
    type: string;
}
/**
 * Reads an ICE candidate line, eg
 * "candidate:842163049 1 udp 1677729535 203.0.113.5 54321 typ srflx raddr 0.0.0.0 rport 0 generation 0"
 */
export declare function parseCandidate(line: string): ICandidate | null;
export declare function addressKind(address: string): 'mdns' | 'ipv4' | 'ipv6';
export declare function addressOf(addressAndPort: string): string;
export declare function compareCandidates(candidateLines: string[], connectionAddress: string, stunSourceByPort: (port: number) => string | undefined): {
    hostCandidates: string[];
    publicAddress: 'matches-connection' | 'differs-from-connection' | 'none';
    stunServerAddress: 'matches-candidate' | 'differs-from-candidate' | 'not-seen';
};

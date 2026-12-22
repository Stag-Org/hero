/**
 * Reads the client's SYN from `tcpdump -n -l -v` output. tcpdump prints an IPv4 packet on two lines: the IP header
 * (with the TTL), then the TCP header with the window and the options in the order the client sent them, eg
 *
 *   IP (tos 0x0, ttl 64, id 2481, offset 0, flags [DF], proto TCP (6), length 60)
 *       127.0.0.1.40726 > 127.0.0.1.8443: Flags [S], cksum 0xfe30, seq 2714795071, win 65495, options [mss 65495,sackOK,TS val 2061539113 ecr 0,nop,wscale 10], length 0
 *
 * An IPv6 packet is on one line, with the hop limit in the header:
 *
 *   IP6 (flowlabel 0x12345, hlim 64, next-header TCP (6) payload length: 40) ::1.54321 > ::1.8444: Flags [S], ...
 */
export interface ITcpSyn {
    source: string;
    ipVersion: 4 | 6;
    ttl: number;
    windowSize: number;
    options: string[];
    mss?: number;
    windowScale?: number;
    ecn: boolean;
    ja4t: string;
}
interface IIpHeader {
    ipVersion: 4 | 6;
    ttl: number;
    rest: string;
}
export declare function parseIpHeader(line: string): IIpHeader | null;
export declare function parseSynLine(line: string, ipHeader: Pick<IIpHeader, 'ipVersion' | 'ttl'>): ITcpSyn | null;
/**
 * Feeds tcpdump's output line by line and calls onSyn for each client SYN (not SYN-ACK).
 */
export declare function createTcpdumpParser(onSyn: (syn: ITcpSyn) => void): (line: string) => void;
export {};

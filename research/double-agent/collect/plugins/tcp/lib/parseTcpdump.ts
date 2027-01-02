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
 *
 * Captured on every interface (`-i any`), a header line also has the interface and direction: `eth0  In  IP (tos ...`.
 */
export interface ITcpSyn {
  source: string;
  ipVersion: 4 | 6;
  ttl: number;
  windowSize: number;
  // option names in the order sent: mss, sackOK, TS, nop, wscale, eol, ...
  options: string[];
  mss?: number;
  windowScale?: number;
  // the SYN asks for ECN (ECE and CWR set)
  ecn: boolean;
  // JA4T: window size, option kinds, MSS and window scale, eg 64240_2-1-3-1-1-4_1460_8
  ja4t: string;
}

const optionKinds: Record<string, number> = {
  eol: 0,
  nop: 1,
  mss: 2,
  wscale: 3,
  sackOK: 4,
  sack: 5,
  TS: 8,
  tfo: 34,
};

// bytes of the options with a fixed size
const optionSizes: Record<string, number> = { nop: 1, mss: 4, wscale: 3, sackOK: 2, TS: 10 };

interface IIpHeader {
  ipVersion: 4 | 6;
  ttl: number;
  // the TCP part when tcpdump printed it on the same line (IPv6)
  rest: string;
}

export function parseIpHeader(line: string): IIpHeader | null {
  const v4 = line.match(/^\S+ (?:(?:\S+ +)?(?:In|Out|B|M|P) +)?IP \(.*?\bttl (\d+),.*?\blength \d+\)\s*(.*)$/);
  if (v4) return { ipVersion: 4, ttl: Number(v4[1]), rest: v4[2] };
  const v6 = line.match(/^\S+ (?:(?:\S+ +)?(?:In|Out|B|M|P) +)?IP6 \(.*?\bhlim (\d+),.*?\bpayload length: \d+\)\s*(.*)$/);
  if (v6) return { ipVersion: 6, ttl: Number(v6[1]), rest: v6[2] };
  return null;
}

export function parseSynLine(
  line: string,
  ipHeader: Pick<IIpHeader, 'ipVersion' | 'ttl'>,
): ITcpSyn | null {
  // a SYN without ACK ("." in tcpdump's flags): [S], or [SEW] (and the AccECN bit) when the client asks for ECN
  const match = line.match(
    /^\s*(\S+) > \S+: Flags \[S([A-Za-z]*)\],.*\bwin (\d+)(?:, options \[([^\]]*)\])?/,
  );
  if (!match) return null;
  // tcpdump writes "address.port"; DoubleAgent keys requests by "address:port"
  const [, sourceDotPort, otherFlags, win, optionList = ''] = match;
  const lastDot = sourceDotPort.lastIndexOf('.');
  const source = `${sourceDotPort.slice(0, lastDot)}:${sourceDotPort.slice(lastDot + 1)}`;

  const options: string[] = [];
  let mss: number;
  let windowScale: number;
  for (const option of optionList.split(',').filter(Boolean)) {
    const [name, value] = option.trim().split(' ');
    options.push(name);
    if (name === 'mss') mss = Number(value);
    if (name === 'wscale') windowScale = Number(value);
  }
  const windowSize = Number(win);
  const kinds = [...options.map(x => optionKinds[x] ?? x), ...eolPadding(options)].join('-');
  return {
    source,
    ipVersion: ipHeader.ipVersion,
    // the initial TTL, before the hops on the way: 64, 128 or 255
    ttl: Math.min(255, 2 ** Math.ceil(Math.log2(ipHeader.ttl))),
    windowSize,
    options,
    mss,
    windowScale,
    ecn: /[EW]/.test(otherFlags),
    ja4t: `${windowSize}_${kinds || '00'}_${mss ?? '00'}_${windowScale ?? '00'}`,
  };
}

// tcpdump stops at the end-of-options (eol) byte. The zero bytes after it, up to a multiple of 4, are in the JA4T too:
// macOS's SYN ends in 4-0-0.
function eolPadding(options: string[]): number[] {
  if (options.at(-1) !== 'eol') return [];
  const size = options.slice(0, -1).reduce((sum, x) => sum + optionSizes[x], 1);
  // NaN with an option of unknown size
  return size % 4 ? new Array(4 - (size % 4)).fill(0) : [];
}

/**
 * Feeds tcpdump's output line by line and calls onSyn for each client SYN (not SYN-ACK).
 */
export function createTcpdumpParser(onSyn: (syn: ITcpSyn) => void): (line: string) => void {
  let ipHeader: IIpHeader | null = null;
  return (line: string) => {
    const header = parseIpHeader(line);
    if (header) {
      if (header.rest) {
        ipHeader = null;
        const syn = parseSynLine(header.rest, header);
        if (syn) onSyn(syn);
      } else {
        ipHeader = header;
      }
      return;
    }
    if (!ipHeader) return;
    const syn = parseSynLine(line, ipHeader);
    ipHeader = null;
    if (syn) onSyn(syn);
  };
}

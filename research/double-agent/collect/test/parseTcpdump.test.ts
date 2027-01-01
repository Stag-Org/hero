import { createTcpdumpParser, ITcpSyn } from '../plugins/tcp/lib/parseTcpdump';

function parse(lines: string[]): ITcpSyn[] {
  const syns: ITcpSyn[] = [];
  const feed = createTcpdumpParser(syn => syns.push(syn));
  lines.forEach(feed);
  return syns;
}

test('reads a SYN over IPv4', () => {
  // tcpdump 4.99 on Linux, a Linux client
  expect(
    parse([
      '01:21:04.244561 IP (tos 0x0, ttl 64, id 2481, offset 0, flags [DF], proto TCP (6), length 60)',
      '    127.0.0.1.40726 > 127.0.0.1.8443: Flags [S], cksum 0xfe30 (incorrect -> 0x5fd3), seq 2714795071, win 65495, options [mss 65495,sackOK,TS val 2061539113 ecr 0,nop,wscale 10], length 0',
    ]),
  ).toEqual([
    {
      source: '127.0.0.1:40726',
      ipVersion: 4,
      ttl: 64,
      windowSize: 65495,
      options: ['mss', 'sackOK', 'TS', 'nop', 'wscale'],
      mss: 65495,
      windowScale: 10,
      ecn: false,
      ja4t: '65495_2-4-8-1-3_65495_10',
    },
  ]);
});

test('reads a SYN over IPv6 and rounds the TTL up to the initial one', () => {
  // tcpdump 4.99 prints an IPv6 packet on one line
  expect(
    parse([
      '01:22:00.000001 IP6 (flowlabel 0x12345, hlim 117, next-header TCP (6) payload length: 44) 2001:db8::1.51234 > 2001:db8::2.443: Flags [S], cksum 0x1234, seq 1, win 64800, options [mss 1440,nop,wscale 8,nop,nop,sackOK], length 0',
    ]),
  ).toEqual([
    {
      source: '2001:db8::1:51234',
      ipVersion: 6,
      ttl: 128,
      windowSize: 64800,
      options: ['mss', 'nop', 'wscale', 'nop', 'nop', 'sackOK'],
      mss: 1440,
      windowScale: 8,
      ecn: false,
      ja4t: '64800_2-1-3-1-1-4_1440_8',
    },
  ]);
});

test('reads a SYN that asks for ECN', () => {
  // macOS 26 sets ECE and CWR on its SYN
  const [syn] = parse([
    '03:47:10.000001 IP (tos 0x0, ttl 52, id 0, offset 0, flags [DF], proto TCP (6), length 64)',
    '    198.51.100.7.53211 > 10.0.0.5.3005: Flags [SEW], cksum 0x1234, seq 1, win 65535, options [mss 1460,nop,wscale 6,nop,nop,TS val 1 ecr 0,sackOK,eol], length 0',
  ]);
  expect(syn).toMatchObject({
    source: '198.51.100.7:53211',
    ttl: 64,
    ecn: true,
    options: ['mss', 'nop', 'wscale', 'nop', 'nop', 'TS', 'sackOK', 'eol'],
  });
});

test('ignores packets that are not a SYN', () => {
  expect(
    parse([
      '01:21:04.244600 IP (tos 0x0, ttl 64, id 0, offset 0, flags [DF], proto TCP (6), length 52)',
      '    127.0.0.1.40726 > 127.0.0.1.8443: Flags [.], cksum 0xfe28, ack 1, win 64, length 0',
    ]),
  ).toEqual([]);
});

test('rounding a high lifetime never exceeds an unsigned byte', () => {
  const [packet] = parse([
    '01:21:04.244561 IP (tos 0x0, ttl 254, id 2481, offset 0, flags [DF], proto TCP (6), length 60)',
      '    127.0.0.1.40726 > 127.0.0.1.8443: Flags [S], cksum 0xfe30 (incorrect -> 0x5fd3), seq 2714795071, win 65495, options [mss 65495,sackOK,TS val 2061539113 ecr 0,nop,wscale 10], length 0',
  ]);
  expect(packet.ttl).toBe(255);
});

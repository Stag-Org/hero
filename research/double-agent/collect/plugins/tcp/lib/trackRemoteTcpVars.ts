import { EventEmitter } from 'events';
import * as os from 'os';
import { spawn, spawnSync } from 'child_process';
import * as readline from 'readline';
import Config from '@double-agent/config';
import { createTcpdumpParser, ITcpSyn } from './parseTcpdump';
import readPcapSyn from './readPcapSyn';

let device = Config.collect.tcpNetworkDevice;
// .env.defaults sets the macOS loopback (lo0). On Linux, use the configured device, else every interface: a local
// browser connects over lo, another machine's over an interface whose name differs (eth0, ens5).
if (os.platform() === 'linux' && (!device || device === 'lo0')) device = 'any';

const isDebug = !!Config.collect.tcpDebug;

type IPacket = Partial<ITcpSyn> & { windowSize: number; ttl: number };

// A request follows its SYN within moments: SYNs are kept this long, and at most this many
const synTtlMs = 60e3;
const maxSyns = 20e3;

/**
 * Records each client's SYN on the server's port. Uses tcpdump when it is installed and allowed to capture (it reads
 * the options, MSS and window scale too, over IPv4 and IPv6), else the pcap module, which doesn't build on Node 26.
 */
export default function trackRemoteTcpVars(serverPort: string | number) {
  // by "address:port" of the client, oldest first
  const packets = new Map<string, { packet: IPacket; time: number }>();
  const emitter = new EventEmitter();
  const record = (addr: string, packet: IPacket): void => {
    const now = Date.now();
    const existing = packets.get(addr);
    // the first SYN counts, not one sent again; after synTtlMs it is another connection from a reused port
    if (existing && now - existing.time < synTtlMs) return;
    packets.delete(addr);
    for (const [oldAddr, entry] of packets) {
      if (packets.size < maxSyns && now - entry.time < synTtlMs) break;
      packets.delete(oldAddr);
    }
    packets.set(addr, { packet, time: now });
    emitter.emit(addr, packet);
  };

  const tcpdump = startTcpdump(serverPort || 443, syn => record(syn.source, syn));
  if (tcpdump) {
    let unavailable = false;
    const markStopped = (): void => {
      unavailable = true;
    };
    tcpdump.once('error', markStopped);
    tcpdump.once('exit', markStopped);
    return {
      get hasError() {
        return unavailable;
      },
      getPacket: (addr: string) => (unavailable ? Promise.resolve(null) : waitForPacket(addr)),
      stop: () => tcpdump.kill(),
    };
  }

  // the SYN arrives before the request, so a missing one (capture not allowed, or stopped) won't come later
  async function waitForPacket(addr: string): Promise<IPacket | null> {
    const entry = packets.get(addr);
    if (entry && Date.now() - entry.time < synTtlMs) return entry.packet;
    return await new Promise(resolve => {
      const onPacket = (packet: IPacket): void => {
        clearTimeout(timeout);
        resolve(packet);
      };
      const timeout = setTimeout(() => {
        emitter.off(addr, onPacket);
        resolve(null);
      }, 5e3);
      emitter.once(addr, onPacket);
    });
  }

  let pcapSession: any;
  let hasError;
  try {
    // optional dependency (needs libpcap): when it is missing, this plugin reports an error instead of stopping the server
    const pcap: any = require('pcap'); // has to be 'any' so that it can deploy on windows
    // @ts-ignore
    pcapSession = new pcap.PcapSession(
      true,
      device,
      `ip proto \\tcp and (tcp port ${serverPort || 443})`,
    );

    // read with readPcapSyn, not pcap.decode: it reads only the fields used here, within the captured bytes
    pcapSession.on('packet', raw_packet => {
      try {
        const syn = readPcapSyn(raw_packet);
        if (!syn) return;
        if (isDebug) console.log('SYN from %s', syn.source);
        record(syn.source, {
          // store without hops
          ttl: 2 ** Math.ceil(Math.log2(syn.ttl)),
          windowSize: syn.windowSize,
        });
      } catch (err) {
        console.log('Error reading a captured packet', err);
      }
    });
  } catch (err) {
    hasError = true;
    console.log(err);
  }

  return {
    hasError,
    getPacket: (addr: string) => waitForPacket(addr),
    stop: () => pcapSession?.close(),
  };
}

function startTcpdump(port: string | number, onSyn: (syn: ITcpSyn) => void) {
  if (spawnSync('tcpdump', ['--version']).error) return null;
  // flags are checked while parsing: BPF's tcp[] offsets don't work for IPv6
  const child = spawn('tcpdump', ['-n', '-l', '-v', '-i', device, `tcp dst port ${Number(port)}`], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.on('error', err => console.log('tcpdump failed', err));
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (data: string) => {
    if (isDebug || /permission|denied|error/i.test(data)) console.log('tcpdump:', data.trim());
  });
  child.on('exit', code => {
    if (!code) return;
    console.log('tcpdump exited with code %s: run as root, or give tcpdump CAP_NET_RAW', code);
  });
  const parse = createTcpdumpParser(onSyn);
  readline.createInterface({ input: child.stdout }).on('line', parse);
  return child;
}

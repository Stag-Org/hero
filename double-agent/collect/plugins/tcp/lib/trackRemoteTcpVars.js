"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = trackRemoteTcpVars;
const events_1 = require("events");
const os = require("os");
const child_process_1 = require("child_process");
const readline = require("readline");
const config_1 = require("@double-agent/config");
const parseTcpdump_1 = require("./parseTcpdump");
const readPcapSyn_1 = require("./readPcapSyn");
let device = config_1.default.collect.tcpNetworkDevice;
// .env.defaults sets the macOS loopback (lo0). On Linux, use the configured device, else the first
// external IPv4 interface (cloud servers often name it ens5, not eth0), else eth0.
if (os.platform() === 'linux' && (!device || device === 'lo0')) {
    const external = Object.entries(os.networkInterfaces()).find(([, addresses]) => addresses?.some(x => x.family === 'IPv4' && !x.internal));
    device = external?.[0] ?? 'eth0';
}
const isDebug = !!config_1.default.collect.tcpDebug;
// A request follows its SYN within moments: SYNs are kept this long, and at most this many
const synTtlMs = 60e3;
const maxSyns = 20e3;
/**
 * Records each client's SYN on the server's port. Uses tcpdump when it is installed and allowed to capture (it reads
 * the options, MSS and window scale too, over IPv4 and IPv6), else the pcap module, which doesn't build on Node 26.
 */
function trackRemoteTcpVars(serverPort) {
    // by "address:port" of the client, oldest first
    const packets = new Map();
    const emitter = new events_1.EventEmitter();
    const record = (addr, packet) => {
        if (packets.has(addr))
            return;
        const now = Date.now();
        for (const [oldAddr, entry] of packets) {
            if (packets.size < maxSyns && now - entry.time < synTtlMs)
                break;
            packets.delete(oldAddr);
        }
        packets.set(addr, { packet, time: now });
        emitter.emit(addr, packet);
    };
    const tcpdump = startTcpdump(serverPort || 443, syn => record(syn.source, syn));
    if (tcpdump) {
        return {
            hasError: false,
            getPacket: (addr) => waitForPacket(addr),
            stop: () => tcpdump.kill(),
        };
    }
    // the SYN arrives before the request, so a missing one (capture not allowed, or stopped) won't come later
    async function waitForPacket(addr) {
        const entry = packets.get(addr);
        if (entry)
            return entry.packet;
        return await new Promise(resolve => {
            const onPacket = (packet) => {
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
    let pcapSession;
    let hasError;
    try {
        // optional dependency (needs libpcap): when it is missing, this plugin reports an error instead of stopping the server
        const pcap = require('pcap'); // has to be 'any' so that it can deploy on windows
        // @ts-ignore
        pcapSession = new pcap.PcapSession(true, device, `ip proto \\tcp and (tcp port ${serverPort || 443})`);
        // read with readPcapSyn, not pcap.decode: it reads only the fields used here, within the captured bytes
        pcapSession.on('packet', raw_packet => {
            try {
                const syn = (0, readPcapSyn_1.default)(raw_packet);
                if (!syn)
                    return;
                if (isDebug)
                    console.log('SYN from %s', syn.source);
                record(syn.source, {
                    // store without hops
                    ttl: 2 ** Math.ceil(Math.log2(syn.ttl)),
                    windowSize: syn.windowSize,
                });
            }
            catch (err) {
                console.log('Error reading a captured packet', err);
            }
        });
    }
    catch (err) {
        hasError = true;
        console.log(err);
    }
    return {
        hasError,
        getPacket: (addr) => waitForPacket(addr),
        stop: () => pcapSession?.close(),
    };
}
function startTcpdump(port, onSyn) {
    if ((0, child_process_1.spawnSync)('tcpdump', ['--version']).error)
        return null;
    // flags are checked while parsing: BPF's tcp[] offsets don't work for IPv6
    const child = (0, child_process_1.spawn)('tcpdump', ['-n', '-l', '-v', '-i', device, `tcp dst port ${Number(port)}`], {
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.on('error', err => console.log('tcpdump failed', err));
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (data) => {
        if (isDebug || /permission|denied|error/i.test(data))
            console.log('tcpdump:', data.trim());
    });
    child.on('exit', code => {
        if (!code)
            return;
        console.log('tcpdump exited with code %s: run as root, or give tcpdump CAP_NET_RAW', code);
    });
    const parse = (0, parseTcpdump_1.createTcpdumpParser)(onSyn);
    readline.createInterface({ input: child.stdout }).on('line', parse);
    return child;
}
//# sourceMappingURL=trackRemoteTcpVars.js.map
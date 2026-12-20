"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = trackRemoteTcpVars;
const events_1 = require("events");
const os = require("os");
const child_process_1 = require("child_process");
const readline = require("readline");
const config_1 = require("@double-agent/config");
const parseTcpdump_1 = require("./parseTcpdump");
let device = config_1.default.collect.tcpNetworkDevice;
// .env.defaults sets the macOS loopback (lo0). On Linux, use the configured device, else the first
// external IPv4 interface (cloud servers often name it ens5, not eth0), else eth0.
if (os.platform() === 'linux' && (!device || device === 'lo0')) {
    const external = Object.entries(os.networkInterfaces()).find(([, addresses]) => addresses?.some(x => x.family === 'IPv4' && !x.internal));
    device = external?.[0] ?? 'eth0';
}
const isDebug = !!config_1.default.collect.tcpDebug;
/**
 * Records each client's SYN on the server's port. Uses tcpdump when it is installed and allowed to capture (it reads
 * the options, MSS and window scale too, over IPv4 and IPv6), else the pcap module, which doesn't build on Node 26.
 */
function trackRemoteTcpVars(serverPort) {
    const packets = {};
    const emitter = new events_1.EventEmitter();
    const record = (addr, packet) => {
        if (packets[addr])
            return;
        packets[addr] = packet;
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
        if (packets[addr])
            return packets[addr];
        return await new Promise(resolve => {
            const timeout = setTimeout(() => {
                emitter.off(addr, resolve);
                resolve(null);
            }, 5e3);
            emitter.once(addr, packet => {
                clearTimeout(timeout);
                resolve(packet);
            });
        });
    }
    let pcapSession;
    let hasError;
    try {
        // optional dependency (needs libpcap): when it is missing, this plugin reports an error instead of stopping the server
        const pcap = require('pcap'); // has to be 'any' so that it can deploy on windows
        const tcpTracker = new pcap.TCPTracker();
        // @ts-ignore
        pcapSession = new pcap.PcapSession(true, device, `ip proto \\tcp and (tcp port ${serverPort || 443})`);
        if (isDebug) {
            tcpTracker.on('session', session => {
                console.log(`Start of session between ${session.src_name} and ${session.dst_name}`);
            });
            tcpTracker.on('end', session => {
                console.log(`End of TCP session between ${session.src_name} and ${session.dst_name}`);
            });
        }
        pcapSession.on('packet', raw_packet => {
            const packet = pcap.decode.packet(raw_packet);
            const ethPayload = packet.payload;
            const ipv4 = ethPayload.payload;
            const tcpPayload = ipv4.payload;
            if (!tcpPayload || !ipv4)
                return;
            const addr = `${ipv4.saddr}:${tcpPayload.sport}`;
            record(addr, {
                // store without hops
                ttl: 2 ** Math.ceil(Math.log2(ipv4.ttl)),
                windowSize: tcpPayload.windowSize,
            });
            tcpTracker.track_packet(packet);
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
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = trackRemoteTcpVars;
const events_1 = require("events");
const os = require("os");
const config_1 = require("@double-agent/config");
let device = config_1.default.collect.tcpNetworkDevice;
// .env.defaults sets the macOS loopback (lo0). On Linux, use the configured device, else the first
// external IPv4 interface (cloud servers often name it ens5, not eth0), else eth0.
if (os.platform() === 'linux' && (!device || device === 'lo0')) {
    const external = Object.entries(os.networkInterfaces()).find(([, addresses]) => addresses?.some(x => x.family === 'IPv4' && !x.internal));
    device = external?.[0] ?? 'eth0';
}
const isDebug = !!config_1.default.collect.tcpDebug;
function trackRemoteTcpVars(serverPort) {
    const packets = {};
    const emitter = new events_1.EventEmitter();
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
            if (!packets[addr]) {
                packets[addr] = {
                    // store without hops
                    ttl: 2 ** Math.ceil(Math.log2(ipv4.ttl)),
                    windowSize: tcpPayload.windowSize,
                };
                emitter.emit(addr, packets[addr]);
            }
            tcpTracker.track_packet(packet);
        });
    }
    catch (err) {
        hasError = true;
        console.log(err);
    }
    async function getPacket(addr) {
        let packet = packets[addr];
        if (!packet) {
            packet = await new Promise(resolve => {
                emitter.once(addr, resolve);
            });
        }
        return packet;
    }
    return {
        hasError,
        getPacket,
        stop: () => pcapSession?.close(),
    };
}
//# sourceMappingURL=trackRemoteTcpVars.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.readQuicInitialVersion = readQuicInitialVersion;
exports.createBindingResponse = createBindingResponse;
const dgram = require("dgram");
const magicCookie = 0x2112a442;
// what each map of senders keeps at most (the oldest go first)
const maxEntries = 50e3;
/**
 * One UDP port (STUN_PORT) that DoubleAgent's plugins share:
 * - a STUN server that answers Binding requests (RFC 5389) with the sender's address, and remembers which address
 *   each source port came from. A page can change the addresses its JavaScript reads, but not the one this server
 *   saw (WebRTC plugin).
 * - a listener for QUIC Initial packets: a page served with `alt-svc: h3=":<STUN_PORT>"` shows whether the browser
 *   tries HTTP/3 (it never gets an answer, so it falls back to TCP). Remembers the addresses that tried.
 */
class UdpProbeServer {
    constructor(port) {
        this.port = port;
        this.sourceByPort = new Map();
        this.quicByAddress = new Map();
        this.sockets = [];
    }
    /**
     * The one server on this port, started (null when it can't listen).
     */
    static shared(port) {
        if (!this.startsByPort.has(port)) {
            const server = new UdpProbeServer(port);
            this.startsByPort.set(port, server.start().then(() => server, error => {
                console.log('DoubleAgent runs without its UDP probe server', error);
                return null;
            }));
        }
        return this.startsByPort.get(port);
    }
    static async stopShared() {
        for (const start of this.startsByPort.values())
            (await start)?.stop();
        this.startsByPort.clear();
    }
    async start() {
        for (const type of ['udp4', 'udp6']) {
            const socket = dgram.createSocket({ type, ipv6Only: type === 'udp6' });
            socket.on('message', (message, remote) => {
                try {
                    this.onMessage(socket, message, remote);
                }
                catch (error) {
                    console.log('UDP probe server: error reading a message from %s', remote.address, error);
                }
            });
            const isListening = await new Promise(resolve => {
                const onBindError = () => resolve(false);
                socket.once('error', onBindError);
                socket.bind(this.port, type === 'udp4' ? '0.0.0.0' : '::', () => {
                    socket.off('error', onBindError);
                    resolve(true);
                });
            });
            // hosts without IPv6 can't bind udp6
            if (isListening) {
                socket.on('error', error => console.log('UDP probe server error', error));
                this.sockets.push(socket);
            }
            else {
                socket.close();
            }
        }
        if (!this.sockets.length) {
            throw new Error(`The UDP probe server couldn't listen on UDP ${this.port}`);
        }
    }
    stop() {
        for (const socket of this.sockets)
            socket.close();
        this.sockets.length = 0;
    }
    sourceOfPort(port) {
        return this.sourceByPort.get(port)?.address;
    }
    /**
     * The QUIC version of the last Initial packet from this address since the given time, if any.
     */
    quicAttemptFrom(address, since) {
        const attempt = this.quicByAddress.get(address);
        return attempt && attempt.time >= since ? attempt.version : undefined;
    }
    onMessage(socket, message, remote) {
        const address = remote.address.replace(/^::ffff:/, '');
        const now = Date.now();
        const quicVersion = readQuicInitialVersion(message);
        if (quicVersion) {
            setLatest(this.quicByAddress, address, { version: quicVersion, time: now });
            return;
        }
        // port 0 can't be answered
        if (!remote.port)
            return;
        const response = createBindingResponse(message, remote.address, remote.port);
        if (!response)
            return;
        setLatest(this.sourceByPort, remote.port, { address, time: now });
        socket.send(response, remote.port, remote.address, error => {
            if (error)
                console.log('UDP probe server: could not answer %s', remote.address, error);
        });
    }
}
UdpProbeServer.startsByPort = new Map();
exports.default = UdpProbeServer;
// Sets the entry last, so the map stays in time order. Keeps the last 10 minutes once a map grows large (ports and
// addresses are reused), and never more than maxEntries.
function setLatest(map, key, value) {
    map.delete(key);
    map.set(key, value);
    if (map.size <= 10e3)
        return;
    const cutoff = value.time - 10 * 60e3;
    for (const [oldKey, entry] of map) {
        if (entry.time >= cutoff && map.size <= maxEntries)
            break;
        map.delete(oldKey);
    }
}
/**
 * A QUIC long-header packet of type Initial (RFC 9000 17.2.2, RFC 9369 for version 2): returns its version in hex.
 */
function readQuicInitialVersion(message) {
    if (message.length < 7)
        return undefined;
    const first = message[0];
    // long header form and the fixed bit
    if ((first & 0xc0) !== 0xc0)
        return undefined;
    const version = message.readUInt32BE(1);
    // 0 is version negotiation
    if (version === 0)
        return undefined;
    const packetType = (first & 0x30) >> 4;
    // Initial is type 0 in QUIC v1 and drafts, 1 in QUIC v2
    const isInitial = version === 0x6b3343cf ? packetType === 1 : packetType === 0;
    if (!isInitial)
        return undefined;
    return version.toString(16).padStart(8, '0');
}
function createBindingResponse(message, address, port) {
    if (message.length < 20)
        return null;
    // Binding request with the RFC 5389 magic cookie
    if (message.readUInt16BE(0) !== 0x0001 || message.readUInt32BE(4) !== magicCookie)
        return null;
    const transactionId = message.subarray(8, 20);
    const ip = address.replace(/^::ffff:/, '');
    const isIpv6 = ip.includes(':');
    const addressBytes = isIpv6 ? ipv6ToBuffer(ip) : Buffer.from(ip.split('.').map(Number));
    // XOR-MAPPED-ADDRESS: the address XOR the magic cookie (and the transaction id for IPv6)
    const xorKey = Buffer.concat([Buffer.alloc(4), transactionId]);
    xorKey.writeUInt32BE(magicCookie, 0);
    const xorAddress = Buffer.from(addressBytes.map((byte, i) => byte ^ xorKey[i]));
    const attribute = Buffer.alloc(4 + 4 + xorAddress.length);
    attribute.writeUInt16BE(0x0020, 0);
    attribute.writeUInt16BE(4 + xorAddress.length, 2);
    attribute.writeUInt8(0, 4);
    attribute.writeUInt8(isIpv6 ? 0x02 : 0x01, 5);
    attribute.writeUInt16BE(port ^ (magicCookie >>> 16), 6);
    xorAddress.copy(attribute, 8);
    const header = Buffer.alloc(20);
    header.writeUInt16BE(0x0101, 0);
    header.writeUInt16BE(attribute.length, 2);
    header.writeUInt32BE(magicCookie, 4);
    transactionId.copy(header, 8);
    return Buffer.concat([header, attribute]);
}
function ipv6ToBuffer(ip) {
    const [head, tail = ''] = ip.split('::');
    const headParts = head ? head.split(':') : [];
    const tailParts = tail ? tail.split(':') : [];
    const zeros = new Array(8 - headParts.length - tailParts.length).fill('0');
    const groups = ip.includes('::') ? [...headParts, ...zeros, ...tailParts] : headParts;
    const buffer = Buffer.alloc(16);
    groups.forEach((group, i) => buffer.writeUInt16BE(parseInt(group, 16), i * 2));
    return buffer;
}
//# sourceMappingURL=UdpProbeServer.js.map
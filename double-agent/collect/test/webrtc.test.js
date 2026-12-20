"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const dgram = require("dgram");
const parseCandidate_1 = require("../plugins/browser-webrtc/lib/parseCandidate");
const UdpProbeServer_1 = require("../lib/UdpProbeServer");
const host = 'candidate:1 1 udp 2122260223 0f1e2d3c-1234-4abc-8def-0123456789ab.local 50000 typ host generation 0';
const srflx = (address, port = 50000) => `candidate:2 1 udp 1686052607 ${address} ${port} typ srflx raddr 0.0.0.0 rport 0 generation 0`;
test('reads candidates', () => {
    expect((0, parseCandidate_1.parseCandidate)(srflx('203.0.113.5'))).toEqual({
        protocol: 'udp',
        address: '203.0.113.5',
        port: 50000,
        type: 'srflx',
    });
    expect((0, parseCandidate_1.parseCandidate)('')).toBeNull();
    expect((0, parseCandidate_1.addressOf)('::ffff:203.0.113.5:443')).toBe('203.0.113.5');
    expect((0, parseCandidate_1.addressOf)('2001:db8::1:443')).toBe('2001:db8::1');
});
test('compares the public address with the connection and the STUN server', () => {
    const noStun = () => undefined;
    expect((0, parseCandidate_1.compareCandidates)([host, srflx('203.0.113.5')], '203.0.113.5', noStun)).toEqual({
        hostCandidates: ['mdns'],
        publicAddress: 'matches-connection',
        stunServerAddress: 'not-seen',
    });
    // behind a proxy: UDP leaves from the browser's host
    expect((0, parseCandidate_1.compareCandidates)([srflx('198.51.100.7')], '203.0.113.5', noStun).publicAddress).toBe('differs-from-connection');
    // only an IPv6 public address for an IPv4 connection: nothing to compare
    expect((0, parseCandidate_1.compareCandidates)([srflx('2001:db8::5')], '203.0.113.5', noStun).publicAddress).toBe('none');
    // a page script rewrote the candidate to the proxy's address; the STUN server saw the host's
    expect((0, parseCandidate_1.compareCandidates)([srflx('203.0.113.5', 61000)], '203.0.113.5', port => port === 61000 ? '198.51.100.7' : undefined).stunServerAddress).toBe('differs-from-candidate');
});
test('answers a STUN Binding request with the XOR-mapped address', () => {
    const request = Buffer.alloc(20);
    request.writeUInt16BE(0x0001, 0);
    request.writeUInt32BE(0x2112a442, 4);
    request.fill(7, 8);
    const response = (0, UdpProbeServer_1.createBindingResponse)(request, '203.0.113.5', 50000);
    expect(response.readUInt16BE(0)).toBe(0x0101);
    expect(response.subarray(8, 20)).toEqual(request.subarray(8, 20));
    expect(response.readUInt16BE(20)).toBe(0x0020);
    expect(response.readUInt16BE(26) ^ 0x2112).toBe(50000);
    const address = [...response.subarray(28, 32)].map((x, i) => x ^ [0x21, 0x12, 0xa4, 0x42][i]);
    expect(address.join('.')).toBe('203.0.113.5');
    const v6 = (0, UdpProbeServer_1.createBindingResponse)(request, '2001:db8::1', 50000);
    expect(v6.readUInt8(25)).toBe(0x02);
    expect(v6.length).toBe(20 + 4 + 20);
    expect((0, UdpProbeServer_1.createBindingResponse)(Buffer.alloc(20), '203.0.113.5', 1)).toBeNull();
});
test('the STUN server remembers which address each port came from', async () => {
    const server = new UdpProbeServer_1.default(0);
    // port 0: let the OS pick; read it back from the socket
    await server.start();
    const port = server.sockets[0].address().port;
    const client = dgram.createSocket('udp4');
    const request = Buffer.alloc(20);
    request.writeUInt16BE(0x0001, 0);
    request.writeUInt32BE(0x2112a442, 4);
    const response = await new Promise(resolve => {
        client.once('message', resolve);
        client.send(request, port, '127.0.0.1');
    });
    expect(response.readUInt16BE(0)).toBe(0x0101);
    expect(server.sourceOfPort(client.address().port)).toBe('127.0.0.1');
    client.close();
    server.stop();
});
test('recognizes a QUIC Initial packet', () => {
    // QUIC v1 Initial: long header, fixed bit, type 0
    const v1 = Buffer.from([0xc3, 0x00, 0x00, 0x00, 0x01, 0x08, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect((0, UdpProbeServer_1.readQuicInitialVersion)(v1)).toBe('00000001');
    // QUIC v2 Initial is type 1
    const v2 = Buffer.from([0xd3, 0x6b, 0x33, 0x43, 0xcf, 0x08, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect((0, UdpProbeServer_1.readQuicInitialVersion)(v2)).toBe('6b3343cf');
    // a Handshake packet (type 2), a short header packet, and a STUN request are not
    expect((0, UdpProbeServer_1.readQuicInitialVersion)(Buffer.from([0xe3, 0, 0, 0, 1, 8, 1, 2]))).toBeUndefined();
    expect((0, UdpProbeServer_1.readQuicInitialVersion)(Buffer.from([0x43, 0, 0, 0, 1, 8, 1, 2]))).toBeUndefined();
    const stun = Buffer.alloc(20);
    stun.writeUInt16BE(0x0001, 0);
    stun.writeUInt32BE(0x2112a442, 4);
    expect((0, UdpProbeServer_1.readQuicInitialVersion)(stun)).toBeUndefined();
});
//# sourceMappingURL=webrtc.test.js.map
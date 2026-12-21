import * as dgram from 'dgram';
import UdpProbeServer from '../lib/UdpProbeServer';

let server: UdpProbeServer;
let socket: dgram.Socket;

const stunRequest = Buffer.alloc(20);
stunRequest.writeUInt16BE(0x0001, 0);
stunRequest.writeUInt32BE(0x2112a442, 4);
// QUIC v1 Initial
const quicInitial = Buffer.from([0xc3, 0x00, 0x00, 0x00, 0x01, 0x08, 1, 2, 3, 4, 5, 6, 7, 8]);

beforeEach(async () => {
  // port 0: let the OS pick
  server = new UdpProbeServer(0);
  await server.start();
  socket = (server as any).sockets[0];
});

afterEach(() => server.stop());

// a datagram, as the socket hands it over
function receive(message: Buffer, address: string, port: number): void {
  socket.emit('message', message, { address, port, family: 'IPv4', size: message.length });
}

test('keeps running after socket errors', () => {
  expect(() => {
    socket.emit('error', new Error('one'));
    socket.emit('error', new Error('two'));
  }).not.toThrow();
});

test('skips a STUN request from port 0', () => {
  expect(() => receive(stunRequest, '127.0.0.1', 0)).not.toThrow();
  expect(server.sourceOfPort(0)).toBeUndefined();
});

test('keeps a bounded number of QUIC senders, the latest', () => {
  for (let i = 0; i < 60e3; i += 1) {
    receive(quicInitial, `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`, 443);
  }
  expect((server as any).quicByAddress.size).toBeLessThanOrEqual(50e3);
  // the last one, 59999
  expect(server.quicAttemptFrom('10.0.234.95', 0)).toBe('00000001');
});

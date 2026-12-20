import * as dgram from 'dgram';

const magicCookie = 0x2112a442;

/**
 * A STUN server that answers Binding requests (RFC 5389) with the sender's address, and remembers which address
 * each source port came from. A page can change the addresses its JavaScript reads, but not the one this server
 * saw.
 */
export default class StunServer {
  private readonly sourceByPort = new Map<number, { address: string; time: number }>();
  private readonly sockets: dgram.Socket[] = [];

  constructor(private readonly port: number) {}

  public async start(): Promise<void> {
    for (const type of ['udp4', 'udp6'] as const) {
      const socket = dgram.createSocket({ type, ipv6Only: type === 'udp6' });
      socket.on('message', (message, remote) => this.onMessage(socket, message, remote));
      const isListening = await new Promise<boolean>(resolve => {
        socket.once('error', () => resolve(false));
        socket.bind(this.port, type === 'udp4' ? '0.0.0.0' : '::', () => resolve(true));
      });
      // hosts without IPv6 can't bind udp6
      if (isListening) this.sockets.push(socket);
      else socket.close();
    }
    if (!this.sockets.length)
      throw new Error(`The STUN server couldn't listen on UDP ${this.port}`);
  }

  public stop(): void {
    for (const socket of this.sockets) socket.close();
    this.sockets.length = 0;
  }

  public sourceOfPort(port: number): string | undefined {
    return this.sourceByPort.get(port)?.address;
  }

  private onMessage(socket: dgram.Socket, message: Buffer, remote: dgram.RemoteInfo): void {
    const response = createBindingResponse(message, remote.address, remote.port);
    if (!response) return;
    const address = remote.address.replace(/^::ffff:/, '');
    this.sourceByPort.set(remote.port, { address, time: Date.now() });
    // ports are reused: keep the last 10 minutes
    if (this.sourceByPort.size > 10e3) {
      const cutoff = Date.now() - 10 * 60e3;
      for (const [port, entry] of this.sourceByPort) {
        if (entry.time < cutoff) this.sourceByPort.delete(port);
      }
    }
    socket.send(response, remote.port, remote.address);
  }
}

export function createBindingResponse(
  message: Buffer,
  address: string,
  port: number,
): Buffer | null {
  if (message.length < 20) return null;
  // Binding request with the RFC 5389 magic cookie
  if (message.readUInt16BE(0) !== 0x0001 || message.readUInt32BE(4) !== magicCookie) return null;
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

function ipv6ToBuffer(ip: string): Buffer {
  const [head, tail = ''] = ip.split('::');
  const headParts = head ? head.split(':') : [];
  const tailParts = tail ? tail.split(':') : [];
  const zeros = new Array(8 - headParts.length - tailParts.length).fill('0');
  const groups = ip.includes('::') ? [...headParts, ...zeros, ...tailParts] : headParts;
  const buffer = Buffer.alloc(16);
  groups.forEach((group, i) => buffer.writeUInt16BE(parseInt(group, 16), i * 2));
  return buffer;
}

/**
 * A frame as the pcap module hands it over: the captured bytes, the pcap header (caplen at byte 8, little endian) and
 * the link type.
 */
export interface IPcapRawPacket {
  buf: Buffer;
  header: Buffer;
  link_type: string;
}

export interface IPcapSyn {
  // "address:port" of the client
  source: string;
  ttl: number;
  windowSize: number;
}

const etherTypeIpv4 = 0x0800;
const etherTypeVlan = [0x8100, 0x88a8];
const protocolTcp = 6;
const tcpFlagSyn = 0x02;
const tcpFlagAck = 0x10;

/**
 * Reads the source, TTL and window of a TCP SYN over IPv4 from a captured frame, or returns null for any other frame.
 * It reads only those fields, each after checking it is inside the captured bytes. The TCP options aren't read:
 * pcap's own decoder throws on option kinds it doesn't know, and doesn't move past an option of length 0.
 */
export default function readPcapSyn(rawPacket: IPcapRawPacket): IPcapSyn | null {
  const { buf, header } = rawPacket;
  if (!buf || !header || header.length < 12) return null;
  const frame = buf.subarray(0, Math.min(header.readUInt32LE(8), buf.length));
  const ipOffset = getIpv4Offset(frame, rawPacket.link_type);
  if (ipOffset === null) return null;
  return readIpv4TcpSyn(frame, ipOffset);
}

function getIpv4Offset(frame: Buffer, linkType: string): number | null {
  switch (linkType) {
    case 'LINKTYPE_ETHERNET': {
      // destination and source MAC, then the EtherType after any VLAN tags
      let offset = 12;
      while (offset + 2 <= frame.length) {
        const etherType = frame.readUInt16BE(offset);
        if (!etherTypeVlan.includes(etherType)) {
          return etherType === etherTypeIpv4 ? offset + 2 : null;
        }
        offset += 4;
      }
      return null;
    }
    case 'LINKTYPE_NULL': {
      // the address family (AF_INET is 2) in the capturing machine's byte order
      if (frame.length < 4) return null;
      return frame.readUInt32LE(0) === 2 || frame.readUInt32BE(0) === 2 ? 4 : null;
    }
    case 'LINKTYPE_RAW':
      return 0;
    case 'LINKTYPE_LINUX_SLL':
      // 16-byte header, the protocol last
      if (frame.length < 16) return null;
      return frame.readUInt16BE(14) === etherTypeIpv4 ? 16 : null;
    default:
      return null;
  }
}

function readIpv4TcpSyn(frame: Buffer, offset: number): IPcapSyn | null {
  if (offset + 20 > frame.length) return null;
  if (frame[offset] >> 4 !== 4) return null;
  const ipHeaderLength = (frame[offset] & 0x0f) * 4;
  if (ipHeaderLength < 20) return null;
  if (frame[offset + 9] !== protocolTcp) return null;
  // only the first fragment holds the TCP header
  if ((frame.readUInt16BE(offset + 6) & 0x1fff) !== 0) return null;

  const tcpOffset = offset + ipHeaderLength;
  // ports, sequence and acknowledgement numbers, offset, flags and window: the first 16 bytes of the TCP header
  if (tcpOffset + 16 > frame.length) return null;
  const flags = frame[tcpOffset + 13];
  if (!(flags & tcpFlagSyn) || flags & tcpFlagAck) return null;

  const sourceAddress = [...frame.subarray(offset + 12, offset + 16)].join('.');
  return {
    source: `${sourceAddress}:${frame.readUInt16BE(tcpOffset)}`,
    ttl: frame[offset + 8],
    windowSize: frame.readUInt16BE(tcpOffset + 14),
  };
}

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
    source: string;
    ttl: number;
    windowSize: number;
}
/**
 * Reads the source, TTL and window of a TCP SYN over IPv4 from a captured frame, or returns null for any other frame.
 * It reads only those fields, each after checking it is inside the captured bytes. The TCP options aren't read:
 * pcap's own decoder throws on option kinds it doesn't know, and doesn't move past an option of length 0.
 */
export default function readPcapSyn(rawPacket: IPcapRawPacket): IPcapSyn | null;

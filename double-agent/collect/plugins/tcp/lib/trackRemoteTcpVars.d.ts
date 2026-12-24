import { ITcpSyn } from './parseTcpdump';
type IPacket = Partial<ITcpSyn> & {
    windowSize: number;
    ttl: number;
};
/**
 * Records each client's SYN on the server's port. Uses tcpdump when it is installed and allowed to capture (it reads
 * the options, MSS and window scale too, over IPv4 and IPv6), else the pcap module, which doesn't build on Node 26.
 */
export default function trackRemoteTcpVars(serverPort: string | number): {
    hasError: any;
    getPacket: (addr: string) => Promise<IPacket>;
    stop: () => any;
};
export {};

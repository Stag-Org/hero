/**
 * One UDP port (STUN_PORT) that DoubleAgent's plugins share:
 * - a STUN server that answers Binding requests (RFC 5389) with the sender's address, and remembers which address
 *   each source port came from. A page can change the addresses its JavaScript reads, but not the one this server
 *   saw (WebRTC plugin).
 * - a listener for QUIC Initial packets: a page served with `alt-svc: h3=":<STUN_PORT>"` shows whether the browser
 *   tries HTTP/3 (it never gets an answer, so it falls back to TCP). Remembers the addresses that tried.
 */
export default class UdpProbeServer {
    readonly port: number;
    private static readonly startsByPort;
    private readonly sourceByPort;
    private readonly quicByAddress;
    private readonly sockets;
    constructor(port: number);
    /**
     * The one server on this port, started (null when it can't listen).
     */
    static shared(port: number): Promise<UdpProbeServer | null>;
    static stopShared(): Promise<void>;
    start(): Promise<void>;
    stop(): void;
    sourceOfPort(port: number): string | undefined;
    /**
     * The QUIC version of the last Initial packet from this address since the given time, if any.
     */
    quicAttemptFrom(address: string, since: number): string | undefined;
    private onMessage;
}
/**
 * A QUIC long-header packet of type Initial (RFC 9000 17.2.2, RFC 9369 for version 2): returns its version in hex.
 */
export declare function readQuicInitialVersion(message: Buffer): string | undefined;
export declare function createBindingResponse(message: Buffer, address: string, port: number): Buffer | null;

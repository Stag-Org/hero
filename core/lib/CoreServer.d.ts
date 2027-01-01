import type HeroCore from '../index';
export interface ICoreServerOptions {
    /**
     * The secret every client must send to connect, as `Authorization: Bearer <secret>`
     * (the Hero client sends it when given `connectionToCore: { host, authToken }`). At least 16 characters without whitespace.
     */
    authToken: string;
    /** Port to listen on. Default 0 (any free port). */
    port?: number;
    /** Address to listen on. Default `127.0.0.1`, so only this machine can connect. */
    host?: string;
    /**
     * Browser origins allowed to connect. A connection that sends an `Origin` header (every browser does) is refused
     * unless its origin is listed. Node clients send no origin.
     */
    allowedOrigins?: string[];
    /** Largest message a client may send, in bytes. Default 16 MB. */
    maxPayloadBytes?: number;
}
/**
 * Serves a HeroCore over WebSockets to clients on other processes or machines. It refuses connections without the
 * shared secret, connections from web pages not in allowedOrigins, and messages larger than maxPayloadBytes.
 */
export default class CoreServer {
    readonly core: HeroCore;
    private readonly options;
    static minAuthTokenLength: number;
    /** null until the server listens */
    get address(): string | null;
    private readonly connections;
    private readonly httpServer;
    private readonly wsServer;
    private readonly authTokenHash;
    private readonly allowedOrigins;
    constructor(core: HeroCore, options: ICoreServerOptions);
    listen(): Promise<string>;
    close(): Promise<void>;
    private getRefusal;
    private onConnection;
}

import * as tls from 'tls';
/**
 * A local DNS-over-TLS resolver, so tests don't depend on public resolvers (#119).
 *
 * It answers every query with 127.0.0.1, except:
 * - names starting with "several.": three A records (127.0.0.1, 127.0.0.2, 127.0.0.3)
 * - names starting with "nxdomain.": NXDOMAIN, no records
 * - names starting with "never.": no answer
 * - names starting with "unanswered-once.": no answer to the first query
 * - names starting with "reset-once.": the first query resets the TCP connection
 * - names starting with "end-always.": every query ends the connection
 */
export default class LocalDnsOverTlsServer {
    port: number;
    readonly connections: tls.TLSSocket[];
    readonly queriesByName: Map<string, number>;
    private readonly tcpConnections;
    private server;
    onQuery: (name: string) => void;
    get dnsOverTlsConnection(): {
        host: string;
        port: number;
        servername: string;
    };
    close(): Promise<void>;
    private listen;
    private onConnection;
    private createResponse;
    static start(): Promise<LocalDnsOverTlsServer>;
}

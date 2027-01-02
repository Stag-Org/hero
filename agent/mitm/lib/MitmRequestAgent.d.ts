import MitmSocket from '@stag-org/unblocked-agent-mitm-socket';
import * as http2 from 'http2';
import * as http from 'http';
import MitmSocketSession from '@stag-org/unblocked-agent-mitm-socket/lib/MitmSocketSession';
import IHttpSocketConnectOptions from '@stag-org/unblocked-specification/agent/net/IHttpSocketConnectOptions';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
import RequestSession from '../handlers/RequestSession';
export default class MitmRequestAgent {
    static defaultMaxConnectionsPerOrigin: number;
    socketSession: MitmSocketSession;
    private readonly session;
    private isClosed;
    private readonly pushParents;
    private readonly maxConnectionsPerOrigin;
    private readonly events;
    private readonly socketPoolByOrigin;
    private readonly socketPoolByResolvedHost;
    private logger;
    private readonly rejectUnauthorized;
    constructor(session: RequestSession);
    request(ctx: IMitmRequestContext): Promise<http2.ClientHttp2Stream | http.ClientRequest>;
    private checkActive;
    freeSocket(ctx: IMitmRequestContext): void;
    close(): void;
    isHostAlpnH2(hostname: string, port: string): Promise<boolean>;
    createSocketConnection(options: IHttpSocketConnectOptions, timeoutMillis?: number): Promise<MitmSocket>;
    private assignSocket;
    /**
     * Whether a connection opened for one host can carry requests for `hostname`. Its certificate must be valid
     * for that host. If the certificate names are unknown, the connection is only shared when certificates aren't
     * being verified.
     */
    private canShareConnection;
    private getSocketPoolByOrigin;
    private http1Request;
    private http2Request;
    private createHttp2Session;
}

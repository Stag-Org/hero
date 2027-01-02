import * as net from 'net';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import IHttpSocketWrapper from '@stag-org/unblocked-specification/agent/net/IHttpSocketWrapper';
import IHttpSocketConnectOptions from '@stag-org/unblocked-specification/agent/net/IHttpSocketConnectOptions';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import MitmSocketSession from './lib/MitmSocketSession';
import CertificateError from './lib/CertificateError';
import certificateCoversHost from './lib/certificateCoversHost';
export { CertificateError, certificateCoversHost };
export default class MitmSocket extends TypedEventEmitter<{
    connect: void;
    dial: void;
    eof: void;
    close: void;
}> implements IHttpSocketWrapper {
    readonly sessionId: string;
    readonly connectOpts: IHttpSocketConnectOptions;
    get isWebsocket(): boolean;
    readonly socketPath: string;
    alpn: string;
    rawApplicationSettings?: Buffer;
    alps?: {
        settings?: {
            id: number;
            value: number;
        }[];
        acceptCh?: {
            domain: string;
            headers: string[];
        };
    };
    socket?: net.Socket;
    dnsResolvedIp?: string;
    remoteAddress?: string;
    localAddress?: string;
    serverName?: string;
    /**
     * The hosts the website's certificate is valid for (DNS names and IP addresses). Undefined if the connection
     * isn't TLS, or the connect binary doesn't report them.
     */
    certificateNames?: string[];
    id: number;
    createTime: Date;
    dnsLookupTime?: Date;
    ipcConnectionTime?: Date;
    connectTime?: Date;
    errorTime?: Date;
    closeTime?: Date;
    isConnected: boolean;
    isReused: boolean;
    isClosing: boolean;
    closedPromise: Resolvable<Date>;
    connectError?: string;
    receivedEOF: boolean;
    private relayFailed;
    protected logger: IBoundLog;
    private server;
    private connectPromise?;
    private listening;
    private socketReadyPromise;
    private events;
    private readonly callStack;
    private closeAfterConnectErrorTimeout?;
    constructor(sessionId: string, logger: IBoundLog, connectOpts: IHttpSocketConnectOptions);
    isReusable(): boolean;
    setProxyUrl(url: string): void;
    /**
     * Whether this connection's certificate is valid for `hostname`. Undefined when the certificate names are unknown.
     */
    isCertificateValidFor(hostname: string): boolean | undefined;
    isHttp2(): boolean;
    close(): void;
    /**
     * The connect process reports why a connect failed (eg, a certificate that failed verification) on its own
     * channel. That report can arrive after it has closed this socket, so wait for it briefly before closing.
     */
    onSocketEnded(): void;
    onConnected(socket: net.Socket): void;
    connect(session: MitmSocketSession, connectTimeoutMillis?: number): Promise<void>;
    onMessage(message: any): void;
    onExit(): void;
    private triggerConnectErrorIfNeeded;
    private onError;
    private cleanupSocket;
}

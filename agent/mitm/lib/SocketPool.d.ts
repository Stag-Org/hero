import MitmSocket from '@stag-org/unblocked-agent-mitm-socket';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import { ClientHttp2Session } from 'http2';
import RequestSession from '../handlers/RequestSession';
import Http2SessionBinding from './Http2SessionBinding';
export default class SocketPool {
    readonly maxConnections: number;
    readonly session: RequestSession;
    alpn?: string;
    isClosing: boolean;
    private readonly events;
    private all;
    private readonly counted;
    private readonly registered;
    private get pooled();
    hasSession(socket: MitmSocket): boolean;
    private free;
    private pending;
    private readonly http2Sessions;
    private queue;
    private logger;
    constructor(origin: string, maxConnections: number, session: RequestSession);
    freeSocket(socket: MitmSocket): void;
    isHttp2(isWebsocket: boolean, createSocket: () => Promise<MitmSocket>): Promise<boolean>;
    getSocket(isWebsocket: boolean, createSocket: () => Promise<MitmSocket>): Promise<MitmSocket>;
    private openSocket;
    close(): void;
    getHttp2Session(): IHttp2Session | undefined;
    registerHttp2Session(client: ClientHttp2Session, mitmSocket: MitmSocket, binding: Http2SessionBinding): void;
    private onSocketClosed;
    private closeHttp2Session;
}
interface IHttp2Session {
    events: EventSubscriber;
    draining?: boolean;
    client: ClientHttp2Session;
    mitmSocket: MitmSocket;
    binding: Http2SessionBinding;
}
export {};

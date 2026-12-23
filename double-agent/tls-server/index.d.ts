import { EventEmitter } from 'events';
import ServerResponse from './lib/ServerResponse';
import IncomingMessage from './lib/IncomingMessage';
/**
 * An https server that hands each request to the listener with the ClientHello of the connection it came over. A child
 * process runs the server: it reads each connection's ClientHello bytes before TLS starts, and sends them with the
 * request.
 */
export default class TlsServer extends EventEmitter {
    private child;
    private port;
    private hasListenResult;
    private listenCallback;
    private readonly options;
    private readonly secureConnectionListener;
    constructor(options: {
        key: Buffer;
        cert: Buffer;
    }, secureConnectionListener: (req: IncomingMessage, res: ServerResponse) => Promise<void>);
    listen(port: number, callback?: (error?: Error) => void): void;
    close(): void;
    private handleChildMessage;
    private handleMessage;
    private finishListen;
    private emitError;
    static createServer(options: any, secureConnectionListener: any): TlsServer;
}

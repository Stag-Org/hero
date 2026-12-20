import { EventEmitter } from 'events';
import { ChildProcess, fork } from 'child_process';
import Config from '@double-agent/config';
import ServerResponse from './lib/ServerResponse';
import IncomingMessage from './lib/IncomingMessage';
import parseClientHello from './lib/parseClientHello';

/**
 * An https server that hands each request to the listener with the ClientHello of the connection it came over. A child
 * process runs the server: it reads each connection's ClientHello bytes before TLS starts, and sends them with the
 * request.
 */
export default class TlsServer extends EventEmitter {
  private child: ChildProcess;
  private port: number;
  private listenCallback: () => void;

  private readonly options: { key: Buffer; cert: Buffer };
  private readonly secureConnectionListener: (
    req: IncomingMessage,
    res: ServerResponse,
  ) => Promise<void>;

  constructor(
    options: { key: Buffer; cert: Buffer },
    secureConnectionListener: (req: IncomingMessage, res: ServerResponse) => Promise<void>,
  ) {
    super();
    this.options = options;
    this.secureConnectionListener = secureConnectionListener;
  }

  public listen(port: number, callback?: () => void): void {
    this.port = port;
    this.listenCallback = callback;

    this.child = fork(`${__dirname}/child`, [], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });

    this.child.on('error', err => {
      console.log('ERROR from tls child process', err);
      this.emit('error', err);
    });

    this.child.on('message', this.handleChildMessage.bind(this));

    this.child.send({
      start: { ...this.options, port },
    });
  }

  public close(): void {
    this.child.kill('SIGKILL');
  }

  private handleChildMessage(message: any): void {
    try {
      this.handleMessage(message);
    } catch (err) {
      console.log('ERROR handling a message from the tls child process', err);
    }
  }

  private handleMessage(message: any): void {
    if (message.started) {
      if (this.listenCallback) this.listenCallback();
      return;
    }

    if (message.error) {
      this.emitError(message.error);
      return;
    }

    if (message.request) {
      const { clientHelloHex, ...request } = message.request;
      if (Config.collect.tlsPrintRaw)
        console.log('\n------ClientHello------\n%s\n', clientHelloHex);
      let clientHello;
      try {
        if (clientHelloHex) clientHello = parseClientHello(Buffer.from(clientHelloHex, 'hex'));
        else this.emitError(`No ClientHello was read for ${request.url}`);
      } catch (err) {
        this.emitError(`Couldn't read the ClientHello for ${request.url}: ${err.message}`);
      }
      const req = new IncomingMessage({ ...request, clientHello });
      const res = new ServerResponse(this.child, req);
      this.secureConnectionListener(req, res).catch(err => {
        console.log('ERROR answering %s', String(request.url).replace(/\n|\r/g, ''), err);
        if (!res.finished) res.writeHead(500).end();
      });
    }
  }

  private emitError(message: string): void {
    this.emit('error', message);
    console.log(`ERROR: ${message}`);
  }

  static createServer(options, secureConnectionListener): TlsServer {
    return new TlsServer(options, secureConnectionListener);
  }
}

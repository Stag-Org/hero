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
  private hasListenResult = false;
  private listening = false;
  private listenCallback: (error?: Error) => void;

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

  // Starts listening on the port. The callback gets an error if the server can't listen (such as EADDRINUSE).
  public listen(port: number, callback?: (error?: Error) => void): void {
    this.port = port;
    this.listenCallback = callback;

    this.child = fork(`${__dirname}/child`, [], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });

    this.child.on('error', err => {
      console.log('ERROR from tls child process', err);
      if (this.hasListenResult) this.emitError(err);
      else this.finishListen(err);
    });
    this.child.once('exit', (code, signal) => {
      if (this.listening) {
        this.listening = false;
        this.emitError(
          new Error(`TLS child exited unexpectedly (${code ?? signal}) on port ${this.port}`),
        );
        return;
      }
      this.finishListen(
        new Error(`The tls child process ended (${code ?? signal}) before listening`),
      );
    });

    this.child.on('message', this.handleChildMessage.bind(this));

    // A failed spawn can return a child without an IPC channel. Its error event carries the cause.
    if (!this.child.connected || typeof this.child.send !== 'function') return;
    this.child.send({
      start: { ...this.options, port },
    });
  }

  public close(): void {
    this.listening = false;
    this.child?.kill('SIGKILL');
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
      this.finishListen();
      return;
    }

    if (message.error) {
      if (this.hasListenResult) this.emitError(message.error);
      else this.finishListen(Object.assign(new Error(message.error), { code: message.code }));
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

  // Calls the listen callback once: when the child listens, or with the first error before it does.
  private finishListen(error?: Error): void {
    if (this.hasListenResult) return;
    this.hasListenResult = true;
    this.listening = !error;
    const callback = this.listenCallback;
    this.listenCallback = null;
    if (error) {
      // nothing listens: stop the child
      this.child?.kill('SIGKILL');
      if (!callback) this.emitError(error);
    }
    callback?.(error);
  }

  private emitError(error: Error | string): void {
    console.log(`ERROR: ${error}`);
    // an 'error' event without a listener would throw
    if (this.listenerCount('error')) this.emit('error', error);
  }

  static createServer(options, secureConnectionListener): TlsServer {
    return new TlsServer(options, secureConnectionListener);
  }
}

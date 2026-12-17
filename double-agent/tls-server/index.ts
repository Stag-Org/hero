import { EventEmitter } from 'events';
import { ChildProcess, fork } from 'child_process';
import Config from '@double-agent/config';
import parseTlsRecordFromStderr from './lib/parseTlsRecordFromStderr';
import ServerResponse from './lib/ServerResponse';
import IncomingMessage from './lib/IncomingMessage';
import IClientHello from './interfaces/IClientHello';

const maxRecentClientHellos = 20;

// The 32-byte client random as hex: OpenSSL prints it as gmt_unix_time and random_bytes
function getClientRandom(clientHello: IClientHello): string | undefined {
  const { unixTime, randomBytes } = (clientHello.random ?? {}) as any;
  if (!unixTime || !randomBytes) return undefined;
  return `${String(unixTime).replace(/^0x/i, '')}${randomBytes}`.toLowerCase();
}

export default class TlsServer extends EventEmitter {
  private child: ChildProcess;
  private port: number;
  private openSslOutput = '';
  private activeRequest: { https?: any; clientHello?: IClientHello; isProcessing?: boolean } = {};
  // ClientHellos read from OpenSSL's trace, newest last. Chrome opens spare connections and can send a request over
  // one whose handshake happened earlier, so a request is matched to its ClientHello by the client random.
  private readonly recentClientHellos: IClientHello[] = [];
  private firstClientHelloSinceReset?: IClientHello;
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

    this.child = fork(`${__dirname}/child`, [], { stdio: ['ignore', 'inherit', 'pipe', 'ipc'] });
    this.child.stderr.setEncoding('utf8');

    this.child.on('error', err => {
      console.log('ERROR from tls child process', err);
      this.emit('error', err);
    });

    this.child.on('message', this.handleChildMessage.bind(this));
    this.child.stderr.on('data', this.handleOpenSslOutput.bind(this));

    this.child.send({
      start: { ...this.options, port },
    });
  }

  public close(): void {
    this.child.kill('SIGKILL');
  }

  private emitRequest(): void {
    if (!this.activeRequest) return;
    if (!this.activeRequest.https) return;
    if (!this.activeRequest.clientHello) return;
    if (this.activeRequest.isProcessing) return;
    this.activeRequest.isProcessing = true;

    const req = new IncomingMessage({
      ...this.activeRequest.https,
      clientHello: this.activeRequest.clientHello,
    });
    const res = new ServerResponse(this.child, req);
    void this.secureConnectionListener(req, res);
  }

  private handleChildMessage(message: any): void {
    if (message.started) {
      if (this.listenCallback) this.listenCallback();
      return;
    }

    if (message.error) {
      this.emitError(message.error);
      return;
    }

    if (message.reset) {
      this.activeRequest = {};
      this.firstClientHelloSinceReset = undefined;
      return;
    }

    if (message.overloaded) {
      this.emit('overloaded');
      return;
    }

    if (message.favicon) {
      return;
    }

    if (message.request) {
      if (this.activeRequest.https) {
        return this.emitError('Found a conflicting https request');
      }
      this.activeRequest.https = message.request;
      this.matchClientHello();
    }
  }

  private handleOpenSslOutput(message: string): void {
    if (Config.collect.tlsPrintRaw) {
      console.log('\n------RAW------\n%s\n\n', message);
    }
    this.openSslOutput += message;
    const messages = this.openSslOutput.split('\n\n');
    this.openSslOutput = messages.pop();

    for (const str of messages) {
      if (!str.includes('ClientHello')) continue;
      try {
        const record = parseTlsRecordFromStderr(str);
        if ((record.header.content as any)?.type === 'ClientHello') {
          this.onClientHello(record.header.content as IClientHello);
        }
      } catch (err) {
        this.emitError(err.message);
      }
    }
  }

  private onClientHello(clientHello: IClientHello): void {
    this.recentClientHellos.push(clientHello);
    if (this.recentClientHellos.length > maxRecentClientHellos) this.recentClientHellos.shift();
    this.firstClientHelloSinceReset ??= clientHello;
    this.matchClientHello();
  }

  private matchClientHello(): void {
    const { https } = this.activeRequest;
    if (!https || this.activeRequest.clientHello) return;
    if (https.clientRandom) {
      this.activeRequest.clientHello = this.recentClientHellos.find(
        x => getClientRandom(x) === https.clientRandom,
      );
    } else {
      // no client random from the child (no keylog event): the first ClientHello since the last request
      this.activeRequest.clientHello = this.firstClientHelloSinceReset;
    }
    this.emitRequest();
  }

  private emitError(message: string): void {
    this.emit('error', message);
    console.log(`ERROR: ${message}`);
  }

  static createServer(options, secureConnectionListener): TlsServer {
    return new TlsServer(options, secureConnectionListener);
  }
}

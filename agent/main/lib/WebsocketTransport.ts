import Log from '@stag-org/commons/lib/Logger';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import WebSocket from 'ws';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import IConnectionTransport from '../interfaces/IConnectionTransport';

const { log } = Log(module);

export class WebsocketTransport implements IConnectionTransport {
  public get url(): string | undefined {
    return this.webSocket?.url;
  }

  public onMessageFn?: (message: string) => void;
  public readonly onCloseFns: (() => void)[] = [];
  public connectedPromise = new Resolvable<void>();
  public isClosed = false;

  private events = new EventSubscriber();
  private webSocket?: WebSocket;

  constructor(urlPromise: Promise<string>) {
    urlPromise
      .then(url => this.connect(url))
      .catch(error => {
        if (!this.connectedPromise.isResolved) this.connectedPromise.reject(error);
      });
  }

  send(message: string): boolean {
    if (!this.isClosed && this.webSocket?.readyState === WebSocket.OPEN) {
      this.webSocket.send(message);
      return true;
    }
    return false;
  }

  close(): void {
    if (this.isClosed) return;
    this.isClosed = true;
    this.connectedPromise.reject(new Error('WebSocket transport closed'), true);
    this.events.close();
    try {
      this.webSocket?.close();
    } catch {}
  }

  private onClosed(): void {
    this.close();
    log.stats('WebSocketTransport.Closed');
    for (const close of this.onCloseFns) close();
  }

  private onMessage(event: string): void {
    this.onMessageFn?.(event);
  }

  private connect(url: string): void {
    if (this.isClosed) return;
    url = url.replace('localhost', '127.0.0.1');
    this.webSocket = new WebSocket(url, [], {
      // Large screenshots and evaluate results can exceed ws's default 100 MiB.
      // Keep a finite per-message bound even for a local Chrome process.
      maxPayload: 256 * 1024 * 1024,
      perMessageDeflate: false,
      followRedirects: true,
    });
    this.webSocket.once('open', this.connectedPromise.resolve);
    this.webSocket.once('error', err => this.connectedPromise.reject(err, true));
    this.events.on(this.webSocket, 'message', this.onMessage.bind(this));
    this.events.once(this.webSocket, 'close', this.onClosed.bind(this));
    this.events.once(this.webSocket, 'error', error => {
      if (!this.connectedPromise.isResolved) this.connectedPromise.reject(error, true);
      if (this.isClosed) return;
      if (error.code !== 'EPIPE') {
        log.error('WebsocketTransport.error', { error, sessionId: null });
      }
    });
  }
}

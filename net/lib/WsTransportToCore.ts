import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import IResolvablePromise from '@stag-org/commons/interfaces/IResolvablePromise';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import TypeSerializer from '@stag-org/commons/lib/TypeSerializer';
import { toUrl } from '@stag-org/commons/lib/utils';
import WebSocket = require('ws');
import DisconnectedError from '../errors/DisconnectedError';
import ITransport, { ITransportEvents } from '../interfaces/ITransport';
import { isWsOpen, sendWsCloseUnexpectedError, wsSend } from './WsUtils';

export default class WsTransportToCore
  extends TypedEventEmitter<ITransportEvents>
  implements ITransport
{
  // set once the host (or the promise for it) resolves
  public host?: string;

  public get isConnected(): boolean {
    return this.connectPromise?.isResolved === true && isWsOpen(this.webSocket);
  }

  public isDisconnecting = false;

  private connectPromise?: IResolvablePromise<void> | null;
  private webSocket?: WebSocket | null;
  private events = new EventSubscriber();
  private readonly hostPromise: Promise<void>;

  constructor(
    host: string | Promise<string>,
    private readonly options: { authToken?: string; maxResponseBytes?: number } = {},
  ) {
    super();
    const limit = options.maxResponseBytes;
    // The ws receiver stores maxPayload as a signed 32-bit integer. Zero
    // or a wrapped value could inadvertently disable the bound.
    if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 0x7fffffff)) {
      throw new RangeError('maxResponseBytes must be an integer from 1 to 2147483647');
    }
    if (typeof host === 'string') {
      this.setHost(host);
    }
    this.onMessage = this.onMessage.bind(this);
    this.disconnect = this.disconnect.bind(this);
    this.setHost = this.setHost.bind(this);
    this.hostPromise = Promise.resolve(host).then(this.setHost);
  }

  public async send(payload: any): Promise<void> {
    if (!isWsOpen(this.webSocket)) {
      this.disconnect();
      throw new DisconnectedError(this.host);
    }

    const message = TypeSerializer.stringify(payload);
    try {
      await wsSend(this.webSocket, message);
    } catch (err) {
      const error = err as Error;
      if (!isWsOpen(this.webSocket)) {
        this.disconnect();
      }
      const { code } = error as any;
      if (code === 'EPIPE' && this.isDisconnecting) {
        throw new DisconnectedError(this.host);
      }
      if (!(error instanceof CanceledPromiseError)) {
        sendWsCloseUnexpectedError(this.webSocket, error.message);
      }
      throw error;
    }
  }

  public disconnect(): void {
    if (this.isDisconnecting) return;
    this.isDisconnecting = true;
    this.connectPromise?.reject(new DisconnectedError(this.host), true);
    this.connectPromise = null;
    this.emit('disconnected');
    this.events.close('error');
    this.events.endGroup('preConnect');
    const webSocket = this.webSocket;
    this.webSocket = null;
    if (webSocket && webSocket.readyState !== WebSocket.CLOSED) {
      try {
        webSocket.terminate();
      } catch (_) {
        // ignore errors terminating
      }
    }
  }

  public async connect(timeoutMs?: number): Promise<void> {
    if (!this.connectPromise) {
      const connectPromise = new Resolvable<void>();
      this.connectPromise = connectPromise;
      this.isDisconnecting = false;
      try {
        await this.hostPromise;
        if (this.connectPromise !== connectPromise) throw new DisconnectedError(this.host);
        const webSocket = new WebSocket(this.host as string, {
          followRedirects: false,
          maxPayload: this.options.maxResponseBytes ?? 100 * 1024 * 1024,
          handshakeTimeout: timeoutMs,
          headers: this.options.authToken
            ? { authorization: `Bearer ${this.options.authToken}` }
            : undefined,
        });
        this.events.group(
          'preConnect',
          this.events.once(webSocket, 'close', (code: number, reason: string) => {
            connectPromise.reject(
              new Error(
                `Error connecting to Websocket host -> Unexpected close code ${code} - ${reason}`,
              ),
              true,
            );
          }),
          this.events.once(webSocket, 'error', err => connectPromise.reject(err, true)),
        );
        this.events.once(webSocket, 'open', () => {
          this.events.once(webSocket, 'close', this.disconnect);
          this.events.on(webSocket, 'error', this.disconnect);
          this.events.endGroup('preConnect');
          connectPromise.resolve();
        });

        this.webSocket = webSocket;
        this.events.on(webSocket, 'message', this.onMessage);
        await connectPromise;
      } catch (error) {
        if (this.connectPromise === connectPromise) {
          connectPromise.reject(error as Error, true);
          this.disconnect();
        }
        throw error;
      }
      if (this.connectPromise === connectPromise) this.emit('connected');
    } else {
      await this.connectPromise;
    }
  }

  private onMessage(message: WebSocket.Data): void {
    try {
      const payload = TypeSerializer.parse(message.toString(), 'REMOTE CORE');
      this.emit('message', payload);
    } catch (_) {
      // close only the connection that sent an unreadable message
      this.disconnect();
    }
  }

  private setHost(host: string): void {
    const url = toUrl(host);
    if (!url) throw new Error('No host given for the connection to Core');
    this.host = url.href;
  }
}

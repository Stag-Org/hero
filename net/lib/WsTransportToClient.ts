import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import TypeSerializer from '@stag-org/commons/lib/TypeSerializer';
import { bindFunctions } from '@stag-org/commons/lib/utils';
import { IncomingMessage } from 'http';
import WebSocket = require('ws');
import ITransport, { ITransportEvents } from '../interfaces/ITransport';
import { isWsOpen, sendWsCloseUnexpectedError, wsSend } from './WsUtils';

export default class WsTransportToClient
  extends TypedEventEmitter<ITransportEvents>
  implements ITransport
{
  public remoteId: string;
  public isConnected = true;
  private events = new EventSubscriber();
  private readonly keepAlive: NodeJS.Timeout;
  private lastActivity: number;

  constructor(
    private webSocket: WebSocket,
    private request: IncomingMessage,
  ) {
    super();
    bindFunctions(this);
    this.events.on(webSocket, 'message', this.onMessage);
    this.events.on(webSocket, 'close', this.onDisconnect.bind(this, null));
    this.events.on(webSocket, 'error', this.onDisconnect);
    this.events.on(webSocket, 'pong', this.onPong);
    this.remoteId = `${request.socket.remoteAddress}:${request.socket.remotePort}`;
    this.lastActivity = Date.now();
    this.keepAlive = setInterval(this.checkAlive, 1000 * 10).unref();
  }

  public async send(payload: any): Promise<void> {
    try {
      let message: string;
      try {
        message = TypeSerializer.stringify(payload);
      } catch (error) {
        if (payload?.responseId == null) throw error;
        message = TypeSerializer.stringify({
          responseId: payload.responseId,
          data: new Error('Could not serialize the response'),
        });
      }
      await wsSend(this.webSocket, message);
      this.lastActivity = Date.now();
    } catch (err) {
      const error = err as Error;
      if (!isWsOpen(this.webSocket)) {
        this.onDisconnect(error);
      }
      if (!(error instanceof CanceledPromiseError)) {
        sendWsCloseUnexpectedError(this.webSocket, 'Response delivery failed');
      }
      throw error;
    }
  }

  public disconnect(fatalError?: Error): void {
    if (!this.isConnected) return;
    if (isWsOpen(this.webSocket)) {
      this.webSocket.close();
    }
    this.onDisconnect(fatalError);
  }

  private checkAlive(): void {
    if (Date.now() - this.lastActivity > 30_000) {
      try {
        this.webSocket.terminate();
      } finally {
        this.onDisconnect(new Error('No activity'));
      }
      return;
    }
    this.webSocket.ping();
  }

  private onPong(): void {
    this.lastActivity = Date.now();
  }

  private onDisconnect(error?: Error | null): void {
    if (!this.isConnected) return;
    this.isConnected = false;
    clearInterval(this.keepAlive);
    // The socket can still emit errors while closing.
    this.events.close('error');
    this.emit('disconnected', error);
  }

  private onMessage(message: WebSocket.Data): void {
    this.lastActivity = Date.now();
    try {
      const payload = TypeSerializer.parse(message.toString(), 'CLIENT');
      this.emit('message', payload);
    } catch (error) {
      // close only the connection that sent an unreadable message
      this.disconnect(error as Error);
    }
  }
}

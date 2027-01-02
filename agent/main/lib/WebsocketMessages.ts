import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';

export interface IWebsocketMessage {
  resourceId: number;
  messageId: number;
  timestamp: number;
  message: string | Buffer;
  source: 'server' | 'client';
}

interface IFrameRecord {
  resourceId: number | undefined;
  browserRequestId?: string;
  isFromServer: boolean;
  message: string | Buffer;
  lastCommandId: number | undefined;
  timestamp: number;
}

export default class WebsocketMessages extends TypedEventEmitter<{
  new: { lastCommandId: number | undefined; message: IWebsocketMessage };
}> {
  private readonly websocketMessages: IWebsocketMessage[] = [];
  private websocketListeners: {
    [resourceId: string]: ((msg: IWebsocketMessage) => any)[];
  } = {};

  private pending: { event: IFrameRecord; bytes: number; timer: NodeJS.Timeout }[] = [];
  private pendingBytes = 0;
  private messageIdCounter = 0;
  private logger: IBoundLog;

  constructor(logger: IBoundLog) {
    super();
    this.logger = logger.createChild(module);
  }

  public cleanup(): void {
    for (const frame of this.pending) clearTimeout(frame.timer);
    this.pending = [];
    this.pendingBytes = 0;
    this.websocketListeners = {};
    this.websocketMessages.length = 0;
  }

  public getMessages(resourceId: number): IWebsocketMessage[] {
    const messages: IWebsocketMessage[] = [];
    for (const message of this.websocketMessages) {
      if (message.resourceId === resourceId) {
        messages.push(message);
      }
    }
    return messages;
  }

  public listen(resourceId: number, listenerFn: (message: IWebsocketMessage) => any): void {
    if (!this.websocketListeners[resourceId]) {
      this.websocketListeners[resourceId] = [];
    }
    this.websocketListeners[resourceId].push(listenerFn);
    // push all existing
    for (const message of this.websocketMessages) {
      if (message.resourceId === resourceId) {
        listenerFn(message);
      }
    }
  }

  public unlisten(resourceId: number, listenerFn: (message: IWebsocketMessage) => any): void {
    const listeners = this.websocketListeners[resourceId];
    if (!listeners) return;
    const idx = listeners.indexOf(listenerFn);
    if (idx >= 0) listeners.splice(idx, 1);
  }

  public onUpgrade(browserRequestId: string, resourceId: number): void {
    const frames = this.pending.filter(frame => frame.event.browserRequestId === browserRequestId);
    for (const frame of frames) this.removePending(frame.event);
    for (const frame of frames) this.record({ ...frame.event, resourceId }, true);
  }

  private removePending(event: IFrameRecord): void {
    const index = this.pending.findIndex(item => item.event === event);
    if (index < 0) return;
    const [frame] = this.pending.splice(index, 1);
    clearTimeout(frame.timer);
    this.pendingBytes -= frame.bytes;
  }

  public record(event: IFrameRecord, isMitmEnabled: boolean): IWebsocketMessage | undefined {
    if (event.resourceId === undefined && isMitmEnabled) {
      if (!event.browserRequestId) return;
      // The browser may deliver data before the upgrade reaches the resource index.
      // Bound orphaned data across the entire browser context.
      const bytes = Buffer.byteLength(event.message);
      if (this.pending.length >= 256 || this.pendingBytes + bytes > 4 * 1024 * 1024) {
        this.logger.warn('WebsocketMessages.PendingLimit', { bytes });
        return;
      }
      const timer = setTimeout(() => this.removePending(event), 30000).unref();
      this.pending.push({ event, bytes, timer });
      this.pendingBytes += bytes;
      return;
    }

    const { resourceId, isFromServer, message, timestamp } = event;

    const resourceMessage = {
      resourceId,
      message,
      messageId: (this.messageIdCounter += 1),
      source: isFromServer ? 'server' : 'client',
      timestamp,
    } as IWebsocketMessage;

    this.websocketMessages.push(resourceMessage);
    this.emit('new', { lastCommandId: event.lastCommandId, message: resourceMessage });

    const listeners = this.websocketListeners[resourceMessage.resourceId];
    if (listeners) {
      for (const listener of listeners) {
        listener(resourceMessage);
      }
    }
    return resourceMessage;
  }
}

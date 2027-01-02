import { EventEmitter } from 'events';
import { Readable, Writable } from 'stream';

/**
 * A minimal DevTools client over Chrome's --remote-debugging-pipe (messages end with a NUL byte). Used only to
 * drive the control browser through pages that need clicks.
 */
export default class CdpPipe extends EventEmitter {
  private lastId = 0;
  private pending = new Map<number, { resolve: (x: any) => void; reject: (e: Error) => void }>();
  private buffer = '';
  private isClosed = false;
  private readonly cancelEvents = new Set<() => void>();

  constructor(
    private readonly writer: Writable,
    reader: Readable,
    private readonly commandTimeoutMs = 30_000,
  ) {
    super();
    reader.setEncoding('utf8');
    reader.on('data', (chunk: string) => this.onData(chunk));
    reader.on('close', () => this.onClose());
    reader.on('error', () => this.onClose());
    writer.on('error', () => this.onClose());
  }

  public send<T = any>(
    method: string,
    params: Record<string, any> = {},
    sessionId?: string,
  ): Promise<T> {
    if (this.isClosed) return Promise.reject(new Error(`${method}: the control browser closed`));
    this.lastId += 1;
    const id = this.lastId;
    const message = JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) });
    let timer: NodeJS.Timeout;
    const response = new Promise<T>((resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`${method}: command timed out after ${this.commandTimeoutMs}ms`));
      }, this.commandTimeoutMs);
      this.pending.set(id, {
        resolve,
        reject: error => reject(new Error(`${method}: ${error.message}`)),
      });
      this.writer.write(`${message}\0`);
    });
    return response.finally(() => {
      clearTimeout(timer);
      this.pending.delete(id);
    });
  }

  /**
   * Resolves with the first event that matches, or rejects after timeoutMs.
   */
  public waitForEvent<T = any>(
    method: string,
    sessionId: string,
    timeoutMs: number,
    filter: (params: T) => boolean = () => true,
  ): Promise<T> {
    const waiting = new Promise<T>((resolve, reject) => {
      const release = (): void => {
        this.off(method, listener);
        clearTimeout(timer);
        this.cancelEvents.delete(cancel);
      };
      const cancel = (): void => {
        release();
        reject(new Error('the control browser closed'));
      };
      const timer = setTimeout(() => {
        release();
        reject(new Error(`timed out after ${timeoutMs}ms waiting for ${method}`));
      }, timeoutMs);
      const listener = (params: T, eventSessionId: string): void => {
        if (eventSessionId !== sessionId || !filter(params)) return;
        release();
        resolve(params);
      };
      if (this.isClosed) return cancel();
      this.cancelEvents.add(cancel);
      this.on(method, listener);
    });
    // A command can fail before its caller gets to await the event.
    // Observe rejection immediately while preserving it for callers that do wait.
    void waiting.catch(() => undefined);
    return waiting;
  }

  private onData(chunk: string): void {
    this.buffer += chunk;
    let end = this.buffer.indexOf('\0');
    while (end >= 0) {
      const raw = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 1);
      end = this.buffer.indexOf('\0');
      const message = JSON.parse(raw);
      if (message.id) {
        const pending = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) pending?.reject(new Error(message.error.message));
        else pending?.resolve(message.result);
      } else if (message.method) {
        this.emit(message.method, message.params, message.sessionId);
      }
    }
  }

  private onClose(): void {
    if (this.isClosed) return;
    this.isClosed = true;
    for (const pending of this.pending.values()) {
      pending.reject(new Error('the control browser closed'));
    }
    this.pending.clear();
    for (const cancel of this.cancelEvents) cancel();
  }
}

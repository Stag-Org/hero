import { EventEmitter } from 'events';
import { Readable, Writable } from 'stream';
/**
 * A minimal DevTools client over Chrome's --remote-debugging-pipe (messages end with a NUL byte). Used only to
 * drive the control browser through pages that need clicks.
 */
export default class CdpPipe extends EventEmitter {
    private readonly writer;
    private lastId;
    private pending;
    private buffer;
    private isClosed;
    constructor(writer: Writable, reader: Readable);
    send<T = any>(method: string, params?: Record<string, any>, sessionId?: string): Promise<T>;
    /**
     * Resolves with the first event that matches, or rejects after timeoutMs.
     */
    waitForEvent<T = any>(method: string, sessionId: string, timeoutMs: number, filter?: (params: T) => boolean): Promise<T>;
    private onData;
    private onClose;
}

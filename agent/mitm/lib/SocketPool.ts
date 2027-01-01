import Queue from '@stag-org/commons/lib/Queue';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import MitmSocket from '@stag-org/unblocked-agent-mitm-socket';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import { ClientHttp2Session } from 'http2';
import RequestSession from '../handlers/RequestSession';
import Http2SessionBinding from './Http2SessionBinding';

export default class SocketPool {
  public alpn?: string;
  public isClosing = false;
  private readonly events = new EventSubscriber();
  private all = new Set<MitmSocket>();
  private readonly counted = new Set<MitmSocket>();
  private readonly registered = new WeakSet<MitmSocket>();
  private get pooled(): number {
    return this.counted.size;
  }
  public hasSession(socket: MitmSocket): boolean {
    return this.registered.has(socket);
  }
  private free = new Set<MitmSocket>();
  private pending: Resolvable<void>[] = [];
  private readonly http2Sessions: IHttp2Session[] = [];
  private queue: Queue;
  private logger: IBoundLog;

  constructor(
    origin: string,
    readonly maxConnections: number,
    readonly session: RequestSession,
  ) {
    this.logger = session.logger.createChild(module, { origin });
    this.queue = new Queue('SOCKET TO ORIGIN');
  }

  public freeSocket(socket: MitmSocket): void {
    this.free.add(socket);
    const pending = this.pending.shift();
    if (pending) {
      pending.resolve();
    }
  }

  public async isHttp2(
    isWebsocket: boolean,
    createSocket: () => Promise<MitmSocket>,
  ): Promise<boolean> {
    if (this.alpn) return this.alpn === 'h2';
    if (this.queue.isActive) {
      const alpn = await this.queue.run(() => Promise.resolve(this.alpn));
      if (alpn) return alpn === 'h2';
    }
    try {
      const socket = await this.getSocket(isWebsocket, createSocket);
      this.freeSocket(socket);
      return socket.isHttp2();
    } catch (err) {
      if (this.session.isClosing) return false;
      throw err;
    }
  }

  public getSocket(
    isWebsocket: boolean,
    createSocket: () => Promise<MitmSocket>,
  ): Promise<MitmSocket> {
    return this.queue.run(async () => {
      const http2Session = this.getHttp2Session();
      if (http2Session && !isWebsocket) {
        return Promise.resolve(http2Session.mitmSocket);
      }

      if (
        !isWebsocket &&
        this.pooled >= this.maxConnections &&
        (this.pending.length || this.free.size === 0)
      ) {
        const pending = new Resolvable<void>();
        this.pending.push(pending);
        await pending.promise;
      }

      if (!isWebsocket && this.free.size) {
        const first = this.free.values().next().value;
        if (first) {
          this.free.delete(first);
          return first;
        }
      }

      const mitmSocket = await createSocket();
      this.events.on(mitmSocket, 'close', this.onSocketClosed.bind(this, mitmSocket));
      this.alpn = mitmSocket.alpn;

      this.all.add(mitmSocket);

      // don't put connections that can't be reused into the pool
      if (!mitmSocket.isHttp2() && !isWebsocket) {
        this.counted.add(mitmSocket);
      }

      return mitmSocket;
    });
  }

  public close(): void {
    this.queue.willStop();
    for (const pending of this.pending) {
      pending.reject(new CanceledPromiseError('Shutting down socket pool'), true);
    }
    this.pending.length = 0;
    for (const session of this.http2Sessions) {
      try {
        session.mitmSocket.close();
        session.client.destroy();
        session.client.unref();
        session.binding.events.close();
        if (!session.client.socket.destroyed) session.client.socket.destroy();
        session.client.close();
      } catch {
        // don't need to log closing sessions
      }
    }
    this.http2Sessions.length = 0;
    for (const socket of this.all) {
      socket.close();
    }
    this.events.close();
    this.all.clear();
    this.free.clear();
    this.queue.stop(new CanceledPromiseError('Shutting down socket pool'));
  }

  public getHttp2Session(): IHttp2Session | undefined {
    return this.http2Sessions.find(s => !s.client.closed && !s.client.destroyed && !s.draining);
  }

  public registerHttp2Session(
    client: ClientHttp2Session,
    mitmSocket: MitmSocket,
    binding: Http2SessionBinding,
  ): void {
    if (this.http2Sessions.some(x => x.client === client)) return;

    const entry: IHttp2Session = { mitmSocket, client, binding };
    this.registered.add(mitmSocket);
    this.http2Sessions.push(entry);
    this.events.on(client, 'close', () => this.closeHttp2Session(entry));
    this.events.on(mitmSocket, 'close', () => this.closeHttp2Session(entry));
    this.events.on(client, 'goaway', code => {
      if (code !== 0) return this.closeHttp2Session(entry);
      entry.draining = true;
      client.close();
    });
  }

  private onSocketClosed(socket: MitmSocket): void {
    this.logger.stats('Socket closed');
    this.session.emit('socket-close', { socket });

    this.free.delete(socket);
    this.all.delete(socket);
    if (!this.counted.delete(socket) || this.session.isClosing) return;
    if (this.pooled < this.maxConnections) this.pending.shift()?.resolve();
  }

  private closeHttp2Session(session: IHttp2Session): void {
    const idx = this.http2Sessions.indexOf(session);
    if (idx < 0) return;
    this.http2Sessions.splice(idx, 1);
    const { mitmSocket, client } = session;
    client.close();
    mitmSocket.close();
  }
}

interface IHttp2Session {
  draining?: boolean;
  client: ClientHttp2Session;
  mitmSocket: MitmSocket;
  binding: Http2SessionBinding;
}

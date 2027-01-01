import { randomBytes } from 'crypto';
import IResolvablePromise from '@stag-org/commons/interfaces/IResolvablePromise';
import { createPromise } from '@stag-org/commons/lib/utils';
import MitmSocket from '@stag-org/unblocked-agent-mitm-socket/index';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import IDnsSettings from '@stag-org/unblocked-specification/agent/net/IDnsSettings';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import RequestSession from '../handlers/RequestSession';
import env from '../env';

// dns-packet ships no types
const dnsPacket: {
  RECURSION_DESIRED: number;
  streamEncode(packet: Record<string, unknown>): Buffer;
  streamDecode(buffer: Buffer): unknown;
} = require('dns-packet');

export default class DnsOverTlsSocket {
  public get host(): string | undefined {
    return this.dnsSettings.dnsOverTlsConnection?.host;
  }

  public get isActive(): boolean {
    return !!this.mitmSocket?.isReusable() && !this.isClosing;
  }

  private readonly dnsSettings: IDnsSettings;
  private mitmSocket: MitmSocket | null = null;
  private isConnected?: Promise<void>;

  private pending = new Map<
    number,
    { host: string; resolvable: IResolvablePromise<IDnsResponse>; isResent: boolean }
  >();

  private buffer: Buffer | null = null;
  private isClosing = false;

  private readonly onClose?: () => void;

  private requestSession: RequestSession | null;
  private logger: IBoundLog;
  private events = new EventSubscriber();

  constructor(dnsSettings: IDnsSettings, requestSession: RequestSession, onClose?: () => void) {
    this.requestSession = requestSession;
    this.logger = requestSession.logger.createChild(module);
    this.dnsSettings = dnsSettings;
    this.onClose = onClose;
  }

  public async lookupARecords(host: string): Promise<IDnsResponse> {
    if (!this.isConnected) {
      this.isConnected = this.connect();
    }
    const attempt = this.isConnected;
    try {
      await attempt;
    } catch (error) {
      if (this.isConnected === attempt) {
        this.isConnected = undefined;
        this.mitmSocket?.close();
        this.mitmSocket = null;
      }
      throw error;
    }
    return this.getDnsResponse(host);
  }

  public close(): void {
    if (this.isClosing) return;
    this.isClosing = true;
    for (const entry of this.pending.values()) {
      entry.resolvable.reject(new CanceledPromiseError('Disconnecting Dns Socket'), true);
    }
    this.pending.clear();
    this.mitmSocket?.close();
    this.events.close();
    this.requestSession = null;
    this.mitmSocket = null;
    if (this.onClose) this.onClose();
  }

  protected async connect(): Promise<void> {
    const session = this.requestSession;
    if (!session) throw new CanceledPromiseError('Dns socket closed');
    const { host, port, servername } = this.dnsSettings.dnsOverTlsConnection || {};
    if (!host) throw new Error('No DNS-over-TLS host configured');
    const mitmSocket = new MitmSocket(session.sessionId, session.logger, {
      host,
      servername,
      port: String(port ?? 853),
      isSsl: true,
      keepAlive: true,
      debug: env.isDebug,
    });
    this.buffer = null;
    this.mitmSocket = mitmSocket;

    await mitmSocket.connect(session.requestAgent.socketSession, 10e3);

    // connect() resolves only after the socket is ready
    this.events.on(mitmSocket.socket as NonNullable<MitmSocket['socket']>, 'data', data => {
      if (this.mitmSocket === mitmSocket) this.onData(data);
    });

    const onCloseRegistration = this.events.on(mitmSocket, 'close', () => {
      // The connection broke while queries were in flight. They would wait for their timeout, so
      // send them again: a reset closes the socket without an 'eof', and an orderly end can close
      // it before its 'eof' arrives.
      if (!this.isClosing && this.pending.size) {
        void this.reconnect();
        return;
      }
      this.isClosing = true;
      if (this.onClose) this.onClose();
    });
    this.events.on(mitmSocket, 'eof', () => {
      this.events.off(onCloseRegistration);
      void this.reconnect();
    });
  }

  private async reconnect(): Promise<void> {
    if (this.isClosing) return;
    this.mitmSocket?.close();
    try {
      this.isConnected = this.connect();
      await this.isConnected;
    } catch (error) {
      this.logger.info('Error re-connecting to dns', {
        error,
      });
      this.disconnect();
      return;
    }
    if (this.isClosing) return;
    // re-run pending queries. Take them out of the map first: getDnsResponse adds a new entry
    // per query, and a Map iterator visits entries added during iteration, so re-querying
    // while iterating this.pending never ends (it blocks the event loop until the heap is full).
    const unanswered = [...this.pending.values()];
    this.pending.clear();
    for (const entry of unanswered) {
      // send each query again only once, so a resolver that drops it every time can't keep us
      // reconnecting until the query times out
      if (entry.isResent) {
        entry.resolvable.reject(new CanceledPromiseError('Dns connection closed twice'), true);
      } else {
        entry.resolvable.resolve(this.getDnsResponse(entry.host, true));
      }
    }
  }

  private getDnsResponse(host: string, isResent = false): Promise<IDnsResponse> {
    const id = this.query({
      name: host,
      class: 'IN',
      type: 'A',
    });
    const resolvable = createPromise<IDnsResponse>(5e3);
    const entry = { host, resolvable, isResent };
    this.pending.set(id, entry);
    // forget queries that time out, so a later reconnect doesn't re-send them
    resolvable.promise.catch(() => {
      if (this.pending.get(id) === entry) this.pending.delete(id);
    });
    return resolvable.promise;
  }

  private disconnect(): void {
    this.close();
  }

  private query(...questions: IQuestion[]): number {
    if (this.pending.size >= 65536) throw new Error('All DNS transaction ids are in use');
    let id = randomBytes(2).readUInt16BE(0);
    while (this.pending.has(id)) id = (id + 1) % 65536;
    const dnsQuery = dnsPacket.streamEncode({
      flags: dnsPacket.RECURSION_DESIRED,
      id,
      questions,
      type: 'query',
    });
    const socket = this.mitmSocket?.socket;
    if (!socket) throw new CanceledPromiseError('Dns socket closed');
    socket.write(dnsQuery);
    return id;
  }

  private onData(data: Buffer): void {
    let buffer = this.buffer === null ? Buffer.from(data) : Buffer.concat([this.buffer, data]);
    this.buffer = buffer;

    while (buffer.byteLength > 2) {
      const messageLength = this.getMessageLength(buffer);
      if (messageLength < 12) {
        return this.disconnect();
      }

      if (buffer.byteLength < messageLength + 2) return;

      // append prefixed byte length
      const next = buffer.slice(0, messageLength + 2);
      const decoded = dnsPacket.streamDecode(next) as IDnsResponse;
      this.pending.get(decoded.id)?.resolvable?.resolve(decoded);
      this.pending.delete(decoded.id);
      buffer = buffer.slice(messageLength + 2);
      this.buffer = buffer;
    }
  }

  // callers make sure the buffer has at least 2 bytes
  private getMessageLength(buffer: Buffer): number {
    // https://tools.ietf.org/html/rfc7858#section-3.3
    // https://tools.ietf.org/html/rfc1035#section-4.2.2
    // The message is prefixed with a two byte length field which gives the
    // message length, excluding the two byte length field.
    return buffer.readUInt16BE(0);
  }
}

interface IQuestion {
  name: string;
  type: string;
  class: string;
}

interface IAnswer {
  name: string;
  type: string;
  class: string;
  ttl: number;
  flush: boolean;
  data: string;
}

interface IDnsResponse {
  id: number;
  type: string;
  flags: number;
  flag_qr: boolean;
  opcode: string;
  flag_aa: boolean;
  flag_tc: boolean;
  flag_rd: boolean;
  flag_ra: boolean;
  flag_z: boolean;
  flag_ad: boolean;
  flag_cd: boolean;
  rcode: string;
  questions: IQuestion[];
  answers: IAnswer[];
  authorities: string[];
  additionals: string[];
}

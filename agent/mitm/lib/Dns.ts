import moment from 'moment';
import * as net from 'net';
import { promises as dns } from 'dns';
import { createPromise } from '@stag-org/commons/lib/utils';
import IResolvablePromise from '@stag-org/commons/interfaces/IResolvablePromise';
import IDnsSettings from '@stag-org/unblocked-specification/agent/net/IDnsSettings';
import DnsOverTlsSocket from './DnsOverTlsSocket';
import RequestSession from '../handlers/RequestSession';

export class Dns {
  /** Explicit host overrides, shared with test fixtures and embedders. */
  public static dnsEntries = new Map<string, IResolvablePromise<IDnsEntry>>();
  // Resolver settings and transport lifetime belong to this session.
  private readonly entries = new Map<string, IResolvablePromise<IDnsEntry>>();
  public socket: DnsOverTlsSocket | null = null;
  private readonly dnsSettings: IDnsSettings = {};

  constructor(private requestSession?: RequestSession | null) {
    if (requestSession) {
      for (const hook of requestSession.hooks) {
        hook.onDnsConfiguration?.(this.dnsSettings);
      }
    }
  }

  /** Returns null when every cached record has expired. */
  public async lookupIp(host: string, retries = 3): Promise<string | null> {
    // if this is an upstream proxy requesting upstream lookup, don't resolve dns
    if (this.requestSession?.upstreamProxyUrl && !this.requestSession.upstreamProxyUseSystemDns)
      return host;
    if (host === 'localhost' || net.isIP(host)) return host;
    // a url's hostname has brackets around an IPv6 address
    const ipv6 = host.match(/^\[(.*)\]$/)?.[1];
    if (ipv6 && net.isIPv6(ipv6)) return ipv6;

    try {
      // get cached (or in process resolver)
      const cachedRecord = await this.getNextCachedARecord(host);
      if (cachedRecord) return cachedRecord;
    } catch (error) {
      if (retries === 0) throw error;
      // if the cache lookup failed, likely because another lookup failed... try again
      return this.lookupIp(host, retries - 1);
    }

    // if not found in cache, perform dns lookup
    let lookupError: Error | undefined;
    try {
      if (this.dnsSettings.dnsOverTlsConnection) {
        const dnsEntry = await this.lookupDnsEntry(host);
        const ip = this.nextIp(dnsEntry) ?? dnsEntry.aRecords[0]?.ip;
        if (ip) return ip;
      }
    } catch (error) {
      lookupError = error as Error;
    }

    // try to resolve using system interface
    try {
      const dnsEntry = await this.systemLookup(host);
      return this.nextIp(dnsEntry);
    } catch (error) {
      // throw the DNS-over-TLS error if there was one (else this one)
      throw lookupError ?? error;
    }
  }

  public close(): void {
    this.entries.clear();
    this.socket?.close();
    this.socket = null;
    this.requestSession = null;
  }

  private async systemLookup(host: string): Promise<IDnsEntry> {
    const dnsEntry = createPromise<IDnsEntry>(10e3);
    void this.doSystemLookup(host, dnsEntry).then(() => null);
    return await dnsEntry.promise;
  }

  private async doSystemLookup(
    host: string,
    dnsEntry: IResolvablePromise<IDnsEntry>,
  ): Promise<void> {
    try {
      this.cacheLookup(host, dnsEntry);
      const lookupAddresses = await dns.lookup(host.split(':')[0], {
        all: true,
        family: 4,
      });
      const entry = <IDnsEntry>{
        aRecords: lookupAddresses.map(x => ({
          expiry: moment().add(10, 'minutes').toDate(),
          ip: x.address,
        })),
      };
      dnsEntry.resolve(entry);
    } catch (error) {
      dnsEntry.reject(error);
    }
  }

  private async lookupDnsEntry(host: string): Promise<IDnsEntry> {
    const existing = this.entries.get(host);
    if (existing && !existing.isResolved) return existing.promise;

    this.socket ??= new DnsOverTlsSocket(
      this.dnsSettings,
      // DNS-over-TLS settings come from the session's hooks, so the session is set here
      this.requestSession as RequestSession,
      () => (this.socket = null),
    );
    const socket = this.socket;

    const dnsEntry = createPromise<IDnsEntry>(10e3);

    // don't wait for promise... allow timeout
    void this.doLookupDnsOverTls(socket, host, dnsEntry).then(() => null);

    return await dnsEntry.promise;
  }

  private async doLookupDnsOverTls(
    socket: DnsOverTlsSocket,
    host: string,
    dnsEntry: IResolvablePromise<IDnsEntry>,
  ): Promise<void> {
    try {
      this.cacheLookup(host, dnsEntry);
      const response = await socket.lookupARecords(host);
      const entry = <IDnsEntry>{
        aRecords: response.answers
          .filter(x => x.type === 'A') // gives non-query records sometimes
          .map(x => ({
            ip: x.data,
            expiry: moment().add(x.ttl, 'seconds').toDate(),
          })),
      };
      dnsEntry.resolve(entry);
    } catch (error) {
      dnsEntry.reject(error);
    }
  }

  private nextIp(dnsEntry: IDnsEntry): string | null {
    // implement rotating
    for (let i = 0; i < dnsEntry.aRecords.length; i += 1) {
      const record = dnsEntry.aRecords[i];
      if (record.expiry > new Date()) {
        // move record to back
        dnsEntry.aRecords.splice(i, 1);
        dnsEntry.aRecords.push(record);
        return record.ip;
      }
    }
    return null;
  }

  private async getNextCachedARecord(name: string): Promise<string | null> {
    const cached = await (Dns.dnsEntries.get(name) ?? this.entries.get(name))?.promise;
    if (cached?.aRecords?.length) {
      return this.nextIp(cached);
    }
    return null;
  }

  /**
   * Shares a lookup in progress within this session, and forgets it once it fails, timeouts
   * included: a cached rejection would fail that host until session shutdown (#211).
   */
  private cacheLookup(host: string, dnsEntry: IResolvablePromise<IDnsEntry>): void {
    this.entries.set(host, dnsEntry);
    dnsEntry.promise.catch(() => {
      if (this.entries.get(host) === dnsEntry) this.entries.delete(host);
    });
  }
}

export interface IDnsEntry {
  aRecords: { ip: string; expiry: Date }[];
}

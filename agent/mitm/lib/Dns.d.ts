import IResolvablePromise from '@stag-org/commons/interfaces/IResolvablePromise';
import DnsOverTlsSocket from './DnsOverTlsSocket';
import RequestSession from '../handlers/RequestSession';
export declare class Dns {
    private requestSession?;
    /** Explicit host overrides, shared with test fixtures and embedders. */
    static dnsEntries: Map<string, IResolvablePromise<IDnsEntry>>;
    private readonly entries;
    socket: DnsOverTlsSocket | null;
    private readonly dnsSettings;
    constructor(requestSession?: RequestSession | null);
    /** Returns null when every cached record has expired. */
    lookupIp(host: string, retries?: number): Promise<string | null>;
    close(): void;
    private systemLookup;
    private doSystemLookup;
    private lookupDnsEntry;
    private doLookupDnsOverTls;
    private nextIp;
    private getNextCachedARecord;
    /**
     * Shares a lookup in progress within this session, and forgets it once it fails, timeouts
     * included: a cached rejection would fail that host until session shutdown (#211).
     */
    private cacheLookup;
}
export interface IDnsEntry {
    aRecords: {
        ip: string;
        expiry: Date;
    }[];
}

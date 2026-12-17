import IResolvablePromise from '@stag-org/commons/interfaces/IResolvablePromise';
import DnsOverTlsSocket from './DnsOverTlsSocket';
import RequestSession from '../handlers/RequestSession';
export declare class Dns {
    private requestSession?;
    static dnsEntries: Map<string, IResolvablePromise<IDnsEntry>>;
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
}
export interface IDnsEntry {
    aRecords: {
        ip: string;
        expiry: Date;
    }[];
}

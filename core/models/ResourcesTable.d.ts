import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import { Database as SqliteDatabase } from 'better-sqlite3';
import IResourceType from '@stag-org/unblocked-specification/agent/net/IResourceType';
import SqliteTable from '@stag-org/commons/lib/SqliteTable';
import IResourceSummary from '@stag-org/hero-interfaces/IResourceSummary';
import IResourceProcessingDetails from '@stag-org/unblocked-agent/interfaces/IResourceProcessingDetails';
export default class ResourcesTable extends SqliteTable<IResourcesRecord> {
    private storedColumns?;
    constructor(db: SqliteDatabase);
    updateReceivedTime(id: number, timestamp: number | undefined): void;
    updateSeenAtCommandId(id: number, seenAtCommandId: number | undefined): void;
    updateBrowserRequestId(id: number, data: {
        tabId?: number;
        browserRequestId?: string;
    }): void;
    get(id: number): IResourcesRecord | undefined;
    getMeta(id: number, includeBody: boolean): Promise<IResourceMeta>;
    save(record: IResourcesRecord): void;
    mergeWithExisting(resourceId: number, existingResource: IResourceMeta, newResourceDetails: IResourceMeta, resourceFailedEvent: IResourceProcessingDetails, error?: Error): void;
    insert(tabId: number | null | undefined, meta: IResourceMetaToInsert, postData: Buffer | undefined, body: Buffer | null | undefined, extras: IResourceProcessingDetails, error?: Error): void;
    withResponseTimeInRange(tabId: number, startTime: number, endTime: number): IResourceSummary[];
    filter(filters: {
        hasResponse?: boolean;
        isGetOrDocument?: boolean;
    }): IResourceSummary[];
    getResponse(resourceId: number): Pick<IResourcesRecord, 'responseEncoding' | 'responseHeaders' | 'statusCode' | 'responseData'> | null;
    getResourcePostDataById(resourceId: number): Buffer | null;
    getResourceBodyById(resourceId: number, decompress?: boolean): Promise<Buffer | null | undefined>;
    private hasColumn;
    static toResourceSummary(record: IResourceSummaryRecord): IResourceSummary;
    static getErrorString(error: Error | string | undefined): string | undefined;
}
export interface IResourcesRecord {
    id: number;
    devtoolsRequestId?: string;
    tabId: number;
    frameId: number;
    socketId: number;
    protocol: string;
    type: IResourceType;
    receivedAtCommandId: number;
    seenAtCommandId: number;
    requestMethod: string;
    requestUrl: string;
    requestHeaders: string;
    requestTrailers?: string;
    requestTimestamp: number;
    requestPostData?: string | Buffer;
    redirectedToUrl?: string;
    statusCode?: number;
    statusMessage?: string;
    responseUrl?: string;
    responseHeaders?: string;
    responseTrailers?: string;
    responseTimestamp?: number;
    responseEncoding?: string;
    responseData?: Buffer;
    responseDataBytes?: number;
    dnsResolvedIp?: string;
    usedArtificialCache: boolean;
    responseIntercepted: boolean;
    isHttp2Push: boolean;
    requestOriginalHeaders: string;
    responseOriginalHeaders: string;
    httpError?: string;
    browserLoadedTimestamp?: number;
    browserServedFromCache?: 'service-worker' | 'disk' | 'prefetch' | 'memory';
    browserLoadFailure?: string;
    browserBlockedReason?: string;
    browserCanceled?: boolean;
    documentUrl: string;
    blockedBy?: string;
    responseBodyTooLargeToRecord?: boolean;
    requestPostDataTooLargeToRecord?: boolean;
}
/** The columns that the resource summary queries select. */
export type IResourceSummaryRecord = Pick<IResourcesRecord, 'id' | 'frameId' | 'tabId' | 'requestUrl' | 'requestMethod' | 'type' | 'statusCode' | 'redirectedToUrl' | 'responseHeaders' | 'browserLoadedTimestamp' | 'responseTimestamp'>;
/** Resources Core requests itself (hero.request) have no tab, frame or document. */
export type IResourceMetaToInsert = Omit<IResourceMeta, 'tabId' | 'frameId' | 'documentUrl' | 'type'> & Partial<Pick<IResourceMeta, 'tabId' | 'frameId' | 'documentUrl' | 'type'>>;

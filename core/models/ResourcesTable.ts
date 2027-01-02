import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import { Database as SqliteDatabase } from 'better-sqlite3';
import IResourceResponse from '@stag-org/unblocked-specification/agent/net/IResourceResponse';
import IResourceType from '@stag-org/unblocked-specification/agent/net/IResourceType';
import SqliteTable from '@stag-org/commons/lib/SqliteTable';
import IResourceSummary from '@stag-org/hero-interfaces/IResourceSummary';
import IResourceProcessingDetails from '@stag-org/unblocked-agent/interfaces/IResourceProcessingDetails';
import { decompressBuffer } from '@stag-org/commons/lib/bufferUtils';

async function decodeBody(
  body: Buffer | null | undefined,
  encoding?: string,
): Promise<Buffer | null | undefined> {
  if (!encoding || !body) return body;
  // Content codings are applied in listed order. Undo the outermost first.
  for (const coding of encoding.split(',').reverse()) {
    body = await decompressBuffer(body, coding.trim().toLowerCase());
  }
  return body;
}

export default class ResourcesTable extends SqliteTable<IResourcesRecord> {
  // the columns of the stored table, which can be a session recorded by an older version
  private storedColumns?: Set<string>;

  constructor(db: SqliteDatabase) {
    super(
      db,
      'Resources',
      [
        ['id', 'INTEGER', 'NOT NULL PRIMARY KEY'],
        ['devtoolsRequestId', 'TEXT'],
        ['tabId', 'INTEGER'],
        ['frameId', 'INTEGER'],
        ['socketId', 'INTEGER'],
        ['protocol', 'TEXT'],
        ['type', 'TEXT'],
        ['receivedAtCommandId', 'INTEGER'],
        ['seenAtCommandId', 'INTEGER'],
        ['requestMethod', 'TEXT'],
        ['requestUrl', 'TEXT'],
        ['requestHeaders', 'TEXT'],
        ['requestTrailers', 'TEXT'],
        ['requestTimestamp', 'DATETIME'],
        ['requestPostData', 'BLOB'],
        ['redirectedToUrl', 'TEXT'],
        ['statusCode', 'INTEGER'],
        ['statusMessage', 'TEXT'],
        ['responseUrl', 'TEXT'],
        ['responseHeaders', 'TEXT'],
        ['responseTrailers', 'TEXT'],
        ['responseTimestamp', 'DATETIME'],
        ['responseEncoding', 'TEXT'],
        ['responseData', 'BLOB'],
        ['responseDataBytes', 'INTEGER'],
        ['dnsResolvedIp', 'TEXT'],
        ['isHttp2Push', 'INTEGER'],
        ['usedArtificialCache', 'INTEGER'],
        ['responseIntercepted', 'INTEGER'],
        ['requestOriginalHeaders', 'TEXT'],
        ['responseOriginalHeaders', 'TEXT'],
        ['httpError', 'TEXT'],
        ['browserLoadedTimestamp', 'DATETIME'],
        ['browserServedFromCache', 'TEXT'],
        ['browserLoadFailure', 'TEXT'],
        ['browserBlockedReason', 'TEXT'],
        ['browserCanceled', 'INTEGER'],
        ['documentUrl', 'TEXT'],
        ['blockedBy', 'TEXT'],
        ['responseBodyTooLargeToRecord', 'INTEGER'],
        ['requestPostDataTooLargeToRecord', 'INTEGER'],
      ],
      true,
    );
  }

  public updateReceivedTime(id: number, timestamp: number | undefined): void {
    const pendingInserts = this.findPendingInserts(x => x[0] === id);
    if (pendingInserts.length) {
      const pending = pendingInserts[pendingInserts.length - 1];
      const index = this.columns.findIndex(x => x[0] === 'browserLoadedTimestamp');
      pending[index] = timestamp;
      return;
    }
    this.db
      .prepare(`update ${this.tableName} set browserLoadedTimestamp=? where id=?`)
      .run(timestamp, id);
  }

  public updateSeenAtCommandId(id: number, seenAtCommandId: number | undefined): void {
    const pending = this.findPendingInserts(row => row[0] === id);
    const index = this.columns.findIndex(column => column[0] === 'seenAtCommandId');
    for (const row of pending) row[index] = seenAtCommandId;
    this.db
      .prepare(`update ${this.tableName} set seenAtCommandId=? where id=?`)
      .run(seenAtCommandId, id);
  }

  public updateBrowserRequestId(
    id: number,
    data: { tabId?: number; browserRequestId?: string },
  ): void {
    const pendingInserts = this.findPendingInserts(x => x[0] === id);
    if (pendingInserts.length) {
      const pending = pendingInserts[pendingInserts.length - 1];
      pending[1] = data.browserRequestId;
      pending[2] = data.tabId;
      return;
    }
    this.db
      .prepare(`update ${this.tableName} set tabId=?, devtoolsRequestId=? where id=?`)
      .run(data.tabId, data.browserRequestId, id);
  }

  public get(id: number): IResourcesRecord | undefined {
    const pending = this.findPendingRecords(x => x[0] === id);
    if (pending.length) return pending[pending.length - 1];

    return <IResourcesRecord>this.db.prepare(`select * from ${this.tableName} where id=?`).get(id);
  }

  public async getMeta(id: number, includeBody: boolean): Promise<IResourceMeta> {
    const columns: (keyof IResourcesRecord)[] = [
      'id',
      'frameId',
      'tabId',
      'type',
      'requestMethod',
      'requestUrl',
      'requestHeaders',
      'requestTrailers',
      'requestTimestamp',
      'documentUrl',
      'redirectedToUrl',
      'receivedAtCommandId',
      'seenAtCommandId',
      'responseUrl',
      'responseHeaders',
      'responseTrailers',
      'responseTimestamp',
      'responseDataBytes',
      'browserLoadedTimestamp',
      'browserLoadFailure',
      'browserServedFromCache',
      'statusCode',
      'statusMessage',
    ];
    if (includeBody) {
      columns.push('responseData', 'requestPostData', 'responseEncoding');
    }
    // a session recorded by an older version (opened read-only) has no such columns
    for (const column of [
      'responseBodyTooLargeToRecord',
      'requestPostDataTooLargeToRecord',
    ] as const) {
      if (this.hasColumn(column)) columns.push(column);
    }
    const record = <IResourcesRecord>this.db
      .prepare(
        `select ${columns.toString()}
        from ${this.tableName} where id=?`,
      )
      .get(id);

    const buffer =
      'responseData' in record
        ? await decodeBody(record.responseData, record.responseEncoding)
        : null;

    return {
      id: record.id,
      frameId: record.frameId,
      tabId: record.tabId,
      url: record.responseUrl ?? record.requestUrl,
      type: record.type,
      documentUrl: record.documentUrl,
      isRedirect: !!record.redirectedToUrl,
      receivedAtCommandId: record.receivedAtCommandId,
      seenAtCommandId: record.seenAtCommandId,
      request: {
        url: record.requestUrl,
        method: record.requestMethod,
        headers: record.requestHeaders ? JSON.parse(record.requestHeaders) : null,
        timestamp: record.requestTimestamp,
        trailers: record.requestTrailers ? JSON.parse(record.requestTrailers) : null,
        postData:
          'requestPostData' in record && record.requestPostData != null
            ? Buffer.from(record.requestPostData)
            : null,
        postDataTooLargeToRecord: record.requestPostDataTooLargeToRecord ? true : undefined,
      },
      response: {
        url: record.responseUrl,
        browserLoadedTime: record.browserLoadedTimestamp,
        browserLoadFailure: record.browserLoadFailure,
        browserServedFromCache: record.browserServedFromCache,
        headers: record.responseHeaders ? JSON.parse(record.responseHeaders) : null,
        trailers: record.responseTrailers ? JSON.parse(record.responseTrailers) : null,
        timestamp: record.responseTimestamp,
        statusCode: record.statusCode,
        statusMessage: record.statusMessage,
        bodyBytes: record.responseDataBytes,
        bodyTooLargeToRecord: record.responseBodyTooLargeToRecord ? true : undefined,
        remoteAddress: null,
        buffer,
      },
    };
  }

  public save(record: IResourcesRecord): void {
    return this.queuePendingInsert([
      record.id,
      record.devtoolsRequestId,
      record.tabId,
      record.frameId,
      record.socketId,
      record.protocol,
      record.type,
      record.receivedAtCommandId,
      record.seenAtCommandId,
      record.requestMethod,
      record.requestUrl,
      record.requestHeaders,
      record.requestTrailers,
      record.requestTimestamp,
      record.requestPostData,
      record.redirectedToUrl,
      record.statusCode,
      record.statusMessage,
      record.responseUrl,
      record.responseHeaders,
      record.responseTrailers,
      record.responseTimestamp,
      record.responseEncoding,
      record.responseData,
      record.responseDataBytes,
      record.dnsResolvedIp,
      record.isHttp2Push ? 1 : 0,
      record.usedArtificialCache ? 1 : 0,
      record.responseIntercepted ? 1 : 0,
      record.requestOriginalHeaders,
      record.responseOriginalHeaders,
      record.httpError,
      record.browserLoadedTimestamp,
      record.browserServedFromCache,
      record.browserLoadFailure,
      record.browserBlockedReason,
      record.browserCanceled ? 1 : 0,
      record.documentUrl,
      record.blockedBy,
      record.responseBodyTooLargeToRecord ? 1 : 0,
      record.requestPostDataTooLargeToRecord ? 1 : 0,
    ]);
  }

  public mergeWithExisting(
    resourceId: number,
    existingResource: IResourceMeta,
    newResourceDetails: IResourceMeta,
    resourceFailedEvent: IResourceProcessingDetails,
    error?: Error,
  ): void {
    const existingDbRecord = this.get(resourceId);
    if (!existingDbRecord) throw new Error(`Resource ${resourceId} was not found to merge into`);
    const newResponse = newResourceDetails.response;

    existingDbRecord.type ??= newResourceDetails.type;
    existingResource.type ??= newResourceDetails.type;
    existingDbRecord.devtoolsRequestId ??= resourceFailedEvent.browserRequestId;
    existingDbRecord.browserBlockedReason = resourceFailedEvent.browserBlockedReason;
    existingDbRecord.browserCanceled = resourceFailedEvent.browserCanceled;
    existingDbRecord.redirectedToUrl ??= resourceFailedEvent.redirectedToUrl;
    existingDbRecord.statusCode ??= newResponse?.statusCode;
    existingDbRecord.statusMessage ??= newResponse?.statusMessage;
    existingDbRecord.browserLoadFailure = newResponse?.browserLoadFailure;
    existingDbRecord.browserLoadedTimestamp ??= newResponse?.browserLoadedTime;
    existingDbRecord.frameId ??= newResourceDetails.frameId;

    // a resource that failed before its response is given an empty one to record the failure on
    const existingResponse = (existingResource.response ??=
      newResponse ?? ({} as IResourceResponse));

    if (newResponse?.headers) {
      const responseHeaders = JSON.stringify(newResponse.headers);
      if (responseHeaders.length > (existingDbRecord.responseHeaders?.length ?? 0)) {
        existingDbRecord.responseHeaders = responseHeaders;
        existingResponse.headers = newResponse.headers;
      }
    }
    if (resourceFailedEvent.responseOriginalHeaders) {
      const responseHeaders = JSON.stringify(resourceFailedEvent.responseOriginalHeaders);
      if (responseHeaders.length > (existingDbRecord.responseOriginalHeaders?.length ?? 0)) {
        existingDbRecord.responseOriginalHeaders = responseHeaders;
      }
    }
    if (error) {
      existingDbRecord.httpError = ResourcesTable.getErrorString(error);
    }

    existingResponse.browserLoadFailure = newResponse?.browserLoadFailure;
    existingResponse.browserLoadedTime ??= existingDbRecord.browserLoadedTimestamp;

    this.save(existingDbRecord);
  }

  public insert(
    // null when the proxy sees the request before the browser reports it
    tabId: number | null | undefined,
    meta: IResourceMetaToInsert,
    postData: Buffer | undefined,
    body: Buffer | null | undefined,
    extras: IResourceProcessingDetails,
    error?: Error,
  ): void {
    const errorString = ResourcesTable.getErrorString(error);

    const codings = Object.entries(meta.response?.headers ?? {})
      .filter(([name]) => name.toLowerCase() === 'content-encoding')
      .flatMap(([, value]) => value ?? []);
    const contentEncoding = codings.length ? codings.join(', ').toLowerCase() : undefined;
    return this.queuePendingInsert([
      meta.id,
      extras.browserRequestId,
      tabId,
      meta.frameId,
      extras.socketId,
      extras.protocol,
      meta.type,
      meta.receivedAtCommandId,
      null,
      meta.request.method,
      meta.request.url,
      JSON.stringify(meta.request.headers ?? {}),
      JSON.stringify(meta.request.trailers ?? {}),
      meta.request.timestamp,
      postData && Buffer.from(postData),
      extras.redirectedToUrl,
      meta.response?.statusCode,
      meta.response?.statusMessage,
      meta.response?.url,
      meta.response ? JSON.stringify(meta.response.headers ?? {}) : undefined,
      meta.response ? JSON.stringify(meta.response.trailers ?? {}) : undefined,
      meta.response?.timestamp,
      contentEncoding,
      meta.response ? body : undefined,
      meta.response?.bodyBytes,
      extras.dnsResolvedIp,
      extras.isHttp2Push ? 1 : 0,
      extras.wasCached ? 1 : 0,
      extras.wasIntercepted ? 1 : 0,
      JSON.stringify(extras.originalHeaders ?? {}),
      JSON.stringify(extras.responseOriginalHeaders ?? {}),
      errorString,
      meta.response?.browserLoadedTime,
      meta.response?.browserServedFromCache,
      meta.response?.browserLoadFailure,
      extras.browserBlockedReason,
      extras.browserCanceled ? 1 : 0,
      meta.documentUrl,
      extras.blockedBy,
      meta.response?.bodyTooLargeToRecord ? 1 : 0,
      meta.request.postDataTooLargeToRecord ? 1 : 0,
    ]);
  }

  public withResponseTimeInRange(
    tabId: number,
    startTime: number,
    endTime: number,
  ): IResourceSummary[] {
    return this.db
      .prepare(
        `select frameId, requestUrl, responseUrl, statusCode, requestMethod, id, tabId, type, redirectedToUrl,
        responseHeaders, browserLoadedTimestamp, responseTimestamp
        from ${this.tableName} where tabId = ? and (
          (browserLoadedTimestamp is null and responseTimestamp >= ? and responseTimestamp <= ?) or
          (browserLoadedTimestamp is not null and browserLoadedTimestamp >= ? and browserLoadedTimestamp <= ?)
        )`,
      )
      .all(tabId, startTime, endTime, startTime, endTime)
      .map(x => ResourcesTable.toResourceSummary(x as IResourceSummaryRecord));
  }

  public filter(filters: { hasResponse?: boolean; isGetOrDocument?: boolean }): IResourceSummary[] {
    const { hasResponse, isGetOrDocument } = filters;

    const whereClause = hasResponse
      ? ' where (responseData is not null or redirectedToUrl is not null)'
      : '';
    const records = this.db
      .prepare(
        `select frameId, requestUrl, responseUrl, statusCode, requestMethod, id, tabId, type, redirectedToUrl, responseHeaders 
from ${this.tableName}${whereClause}`,
      )
      .all() as IResourceSummaryRecord[];

    return records
      .filter(resource => {
        if (hasResponse && (!resource.responseHeaders || resource.responseHeaders === '{}')) {
          return false;
        }
        if (isGetOrDocument && resource.requestMethod !== 'GET') {
          // if this is a POST of a document, allow it
          if (resource.type !== 'Document') {
            return false;
          }
        }
        return true;
      })
      .map(ResourcesTable.toResourceSummary);
  }

  public getResponse(
    resourceId: number,
  ): Pick<
    IResourcesRecord,
    'responseEncoding' | 'responseHeaders' | 'statusCode' | 'responseData'
  > | null {
    const pending = this.findPendingRecords(x => x[0] === resourceId);
    if (pending.length) return pending[pending.length - 1];
    const record = <
      Pick<IResourcesRecord, 'responseEncoding' | 'responseHeaders' | 'statusCode' | 'responseData'>
    >this.db
      .prepare(
        `select responseEncoding, responseHeaders, statusCode, responseData from ${this.tableName} where id=? limit 1`,
      )
      .get(resourceId);
    if (!record) return null;
    return record;
  }

  public getResourcePostDataById(resourceId: number): Buffer | null {
    const pendingRecords = this.findPendingRecords(x => x[0] === resourceId);

    let record = pendingRecords.find(x => !!x.requestPostData);

    if (!record) {
      record = <any>(
        this.db
          .prepare(`select requestPostData from ${this.tableName} where id=? limit 1`)
          .get(resourceId)
      );
    }

    return record?.requestPostData?.length ? Buffer.from(record.requestPostData) : null;
  }

  public async getResourceBodyById(
    resourceId: number,
    decompress = true,
  ): Promise<Buffer | null | undefined> {
    const pendingRecords = this.findPendingRecords(x => x[0] === resourceId);

    let record = pendingRecords.find(x => !!x.responseData);

    if (!record) {
      record = <IResourcesRecord | undefined>(
        this.db
          .prepare(
            `select responseData, responseEncoding from ${this.tableName} where id=? limit 1`,
          )
          .get(resourceId)
      );
    }
    if (!record) return null;

    const { responseData, responseEncoding } = record;
    if (!decompress) return responseData;
    return await decodeBody(responseData, responseEncoding);
  }

  private hasColumn(name: keyof IResourcesRecord): boolean {
    this.storedColumns ??= new Set(
      this.db
        .prepare(`select * from ${this.tableName} limit 0`)
        .columns()
        .map(x => x.name),
    );
    return this.storedColumns.has(name);
  }

  public static toResourceSummary(record: IResourceSummaryRecord): IResourceSummary {
    const headers =
      (typeof record.responseHeaders === 'string'
        ? JSON.parse(record.responseHeaders ?? '{}')
        : record.responseHeaders) ?? {};

    return {
      id: record.id,
      frameId: record.frameId,
      tabId: record.tabId,
      url: record.requestUrl, // only use requestUrl - we need to know redirects
      method: record.requestMethod,
      type: record.type,
      statusCode: record.statusCode,
      redirectedToUrl: record.redirectedToUrl,
      timestamp: record.browserLoadedTimestamp ?? record.responseTimestamp,
      hasResponse: !!record.responseHeaders,
      contentType: headers['Content-Type'] ?? headers['content-type'],
    };
  }

  public static getErrorString(error: Error | string | undefined): string | undefined {
    if (!error) return undefined;
    if (typeof error === 'string') return error;
    // name, stack and message are read explicitly: they are usually not own enumerable properties
    return JSON.stringify({
      ...error,
      name: error.name,
      stack: error.stack,
      message: error.message,
    });
  }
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
export type IResourceSummaryRecord = Pick<
  IResourcesRecord,
  | 'id'
  | 'frameId'
  | 'tabId'
  | 'requestUrl'
  | 'requestMethod'
  | 'type'
  | 'statusCode'
  | 'redirectedToUrl'
  | 'responseHeaders'
  | 'browserLoadedTimestamp'
  | 'responseTimestamp'
>;

/** Resources Core requests itself (hero.request) have no tab, frame or document. */
export type IResourceMetaToInsert = Omit<
  IResourceMeta,
  'tabId' | 'frameId' | 'documentUrl' | 'type'
> &
  Partial<Pick<IResourceMeta, 'tabId' | 'frameId' | 'documentUrl' | 'type'>>;

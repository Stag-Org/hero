"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const SqliteTable_1 = __importDefault(require("@stag-org/commons/lib/SqliteTable"));
const bufferUtils_1 = require("@stag-org/commons/lib/bufferUtils");
async function decodeBody(body, encoding) {
    if (!encoding || !body)
        return body;
    // Content codings are applied in listed order. Undo the outermost first.
    for (const coding of encoding.split(',').reverse()) {
        body = await (0, bufferUtils_1.decompressBuffer)(body, coding.trim().toLowerCase());
    }
    return body;
}
class ResourcesTable extends SqliteTable_1.default {
    constructor(db) {
        super(db, 'Resources', [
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
        ], true);
    }
    updateReceivedTime(id, timestamp) {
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
    updateSeenAtCommandId(id, seenAtCommandId) {
        const pending = this.findPendingInserts(row => row[0] === id);
        const index = this.columns.findIndex(column => column[0] === 'seenAtCommandId');
        for (const row of pending)
            row[index] = seenAtCommandId;
        this.db
            .prepare(`update ${this.tableName} set seenAtCommandId=? where id=?`)
            .run(seenAtCommandId, id);
    }
    updateBrowserRequestId(id, data) {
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
    get(id) {
        const pending = this.findPendingRecords(x => x[0] === id);
        if (pending.length)
            return pending[pending.length - 1];
        return this.db.prepare(`select * from ${this.tableName} where id=?`).get(id);
    }
    async getMeta(id, includeBody) {
        const columns = [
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
        ]) {
            if (this.hasColumn(column))
                columns.push(column);
        }
        const record = this.db
            .prepare(`select ${columns.toString()}
        from ${this.tableName} where id=?`)
            .get(id);
        const buffer = 'responseData' in record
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
                postData: 'requestPostData' in record && record.requestPostData != null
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
    save(record) {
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
    mergeWithExisting(resourceId, existingResource, newResourceDetails, resourceFailedEvent, error) {
        const existingDbRecord = this.get(resourceId);
        if (!existingDbRecord)
            throw new Error(`Resource ${resourceId} was not found to merge into`);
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
            newResponse ?? {});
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
    insert(
    // null when the proxy sees the request before the browser reports it
    tabId, meta, postData, body, extras, error) {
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
    withResponseTimeInRange(tabId, startTime, endTime) {
        return this.db
            .prepare(`select frameId, requestUrl, responseUrl, statusCode, requestMethod, id, tabId, type, redirectedToUrl,
        responseHeaders, browserLoadedTimestamp, responseTimestamp
        from ${this.tableName} where tabId = ? and (
          (browserLoadedTimestamp is null and responseTimestamp >= ? and responseTimestamp <= ?) or
          (browserLoadedTimestamp is not null and browserLoadedTimestamp >= ? and browserLoadedTimestamp <= ?)
        )`)
            .all(tabId, startTime, endTime, startTime, endTime)
            .map(x => ResourcesTable.toResourceSummary(x));
    }
    filter(filters) {
        const { hasResponse, isGetOrDocument } = filters;
        const whereClause = hasResponse
            ? ' where (responseData is not null or redirectedToUrl is not null)'
            : '';
        const records = this.db
            .prepare(`select frameId, requestUrl, responseUrl, statusCode, requestMethod, id, tabId, type, redirectedToUrl, responseHeaders 
from ${this.tableName}${whereClause}`)
            .all();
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
    getResponse(resourceId) {
        const pending = this.findPendingRecords(x => x[0] === resourceId);
        if (pending.length)
            return pending[pending.length - 1];
        const record = this.db
            .prepare(`select responseEncoding, responseHeaders, statusCode, responseData from ${this.tableName} where id=? limit 1`)
            .get(resourceId);
        if (!record)
            return null;
        return record;
    }
    getResourcePostDataById(resourceId) {
        const pendingRecords = this.findPendingRecords(x => x[0] === resourceId);
        let record = pendingRecords.find(x => !!x.requestPostData);
        if (!record) {
            record = (this.db
                .prepare(`select requestPostData from ${this.tableName} where id=? limit 1`)
                .get(resourceId));
        }
        return record?.requestPostData?.length ? Buffer.from(record.requestPostData) : null;
    }
    async getResourceBodyById(resourceId, decompress = true) {
        const pendingRecords = this.findPendingRecords(x => x[0] === resourceId);
        let record = pendingRecords.find(x => !!x.responseData);
        if (!record) {
            record = (this.db
                .prepare(`select responseData, responseEncoding from ${this.tableName} where id=? limit 1`)
                .get(resourceId));
        }
        if (!record)
            return null;
        const { responseData, responseEncoding } = record;
        if (!decompress)
            return responseData;
        return await decodeBody(responseData, responseEncoding);
    }
    hasColumn(name) {
        this.storedColumns ??= new Set(this.db
            .prepare(`select * from ${this.tableName} limit 0`)
            .columns()
            .map(x => x.name));
        return this.storedColumns.has(name);
    }
    static toResourceSummary(record) {
        const headers = (typeof record.responseHeaders === 'string'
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
    static getErrorString(error) {
        if (!error)
            return undefined;
        if (typeof error === 'string')
            return error;
        // name, stack and message are read explicitly: they are usually not own enumerable properties
        return JSON.stringify({
            ...error,
            name: error.name,
            stack: error.stack,
            message: error.message,
        });
    }
}
exports.default = ResourcesTable;
//# sourceMappingURL=ResourcesTable.js.map
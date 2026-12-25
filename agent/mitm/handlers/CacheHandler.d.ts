import HttpResponseCache from '../lib/HttpResponseCache';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
export default class CacheHandler {
    readonly responseCache: HttpResponseCache | null;
    readonly ctx: IMitmRequestContext;
    static isEnabled: boolean;
    didProposeCachedResource: boolean;
    shouldServeCachedData: boolean;
    private recorder;
    private cachedFile;
    private proposedResource;
    /**
     * The response body, still content-encoded. Null when it was larger than the session's maxRecordedBodyBytes: it
     * was passed on to the browser, but not kept.
     */
    get buffer(): Buffer | null;
    /** True when the response body was larger than the session's maxRecordedBodyBytes, so none of it was kept. */
    get bodyTooLargeToRecord(): boolean;
    get cacheData(): Buffer | null;
    constructor(responseCache: HttpResponseCache | null, ctx: IMitmRequestContext);
    onRequest(): void;
    onHttp2PushStream(): void;
    onResponseData(chunk: Buffer): Buffer | null;
    onResponseHeaders(): void;
    onResponseEnd(): void;
    private record;
    private useCached;
}

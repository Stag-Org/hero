import HttpResponseCache from '../lib/HttpResponseCache';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
export default class CacheHandler {
    readonly responseCache: HttpResponseCache | null;
    readonly ctx: IMitmRequestContext;
    static isEnabled: boolean;
    didProposeCachedResource: boolean;
    shouldServeCachedData: boolean;
    private readonly data;
    get buffer(): Buffer;
    get cacheData(): Buffer | null;
    constructor(responseCache: HttpResponseCache | null, ctx: IMitmRequestContext);
    onRequest(): void;
    onHttp2PushStream(): void;
    onResponseData(chunk: Buffer): Buffer | null;
    onResponseHeaders(): void;
    onResponseEnd(): void;
    private useCached;
}

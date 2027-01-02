import Log from '@stag-org/commons/lib/Logger';
import HttpResponseCache from '../lib/HttpResponseCache';
import BodyRecorder from '../lib/BodyRecorder';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
import ResourceState from '../interfaces/ResourceState';
import HeadersHandler from './HeadersHandler';
import env from '../env';

const { log } = Log(module);

export default class CacheHandler {
  public static isEnabled = env.enableMitmCache;
  public didProposeCachedResource = false;
  public shouldServeCachedData = false;
  private recorder: BodyRecorder | null = null;
  private cachedFile: Buffer | null = null;
  // the entry whose etag went out as a validator: kept so a 304 can be answered even if the shared
  // cache evicts it meanwhile (#197)
  private proposedResource: ReturnType<HttpResponseCache['get']> = null;

  /**
   * The response body, still content-encoded. Null when it was larger than the session's maxRecordedBodyBytes: it
   * was passed on to the browser, but not kept.
   */
  public get buffer(): Buffer | null {
    if (!this.recorder) return Buffer.alloc(0);
    return this.recorder.body;
  }

  /** True when the response body was larger than the session's maxRecordedBodyBytes, so none of it was kept. */
  public get bodyTooLargeToRecord(): boolean {
    return this.recorder?.isTooLarge ?? false;
  }

  public get cacheData(): Buffer | null {
    if (!this.shouldServeCachedData) return null;
    return this.cachedFile;
  }

  constructor(
    readonly responseCache: HttpResponseCache | null,
    readonly ctx: IMitmRequestContext,
  ) {}

  public onRequest(): void {
    const ctx = this.ctx;
    ctx.setState(ResourceState.CheckCacheOnRequest);
    if (!CacheHandler.isEnabled) return;

    // only cache get (don't do preflight, post, etc)
    if (
      ctx.method === 'GET' &&
      !HeadersHandler.getRequestHeader(ctx, 'range') &&
      !HeadersHandler.getRequestHeader(ctx, 'if-modified-since') &&
      !HeadersHandler.getRequestHeader(ctx, 'if-none-match')
    ) {
      const cache = this.responseCache?.get(ctx.url.href);

      if (cache?.etag) {
        const key = this.ctx.isServerHttp2 ? 'if-none-match' : 'If-None-Match';
        ctx.requestHeaders[key] = cache.etag;
        this.didProposeCachedResource = true;
        this.proposedResource = cache;
      }
    }
  }

  public onHttp2PushStream(): void {
    this.ctx.setState(ResourceState.CheckCacheOnRequest);
    if (!CacheHandler.isEnabled) return;
    // Push does not send our validator. Consume the actual pushed response.
  }

  public onResponseData(chunk: Buffer): Buffer {
    this.record(chunk);
    return chunk;
  }

  public onResponseHeaders(): void {
    if (!CacheHandler.isEnabled) return;
    if (this.didProposeCachedResource && this.ctx.status === 304) {
      if (this.useCached()) {
        this.ctx.status = 200;
        this.ctx.statusMessage = 'OK';
        // A validator can introduce Vary or prohibit further storage.
        if (this.cachedFile)
          this.responseCache?.add(
            this.ctx.url.href,
            this.cachedFile,
            this.ctx.responseHeaders ?? {},
          );
      }
    }
  }

  public onResponseEnd(): void {
    const ctx = this.ctx;
    ctx.setState(ResourceState.CheckCacheOnResponseEnd);
    if (!CacheHandler.isEnabled) return;
    const body = this.recorder?.body;
    if (
      this.didProposeCachedResource &&
      ctx.status === 200 &&
      !this.shouldServeCachedData &&
      !body?.length
    )
      this.responseCache?.remove(ctx.url.href);
    if (
      ctx.method === 'GET' &&
      ctx.status === 200 &&
      !HeadersHandler.getRequestHeader(ctx, 'range') &&
      !Object.keys(ctx.responseHeaders ?? {}).some(key => key.toLowerCase() === 'content-range') &&
      !this.shouldServeCachedData &&
      !ctx.didInterceptResource &&
      body?.length
    ) {
      const resHeaders = ctx.responseHeaders;
      this.responseCache?.add(ctx.url.href, body, resHeaders ?? {});
    }
  }

  private record(chunk: Buffer): void {
    if (!this.recorder) {
      const maxBytes = this.ctx.requestSession?.maxRecordedBodyBytes ?? env.maxRecordedBodyBytes;
      this.recorder = new BodyRecorder(maxBytes);
    }
    if (this.recorder.isTooLarge) return;
    this.recorder.add(chunk);
    if (this.recorder.isTooLarge) {
      log.info('MitmHttpRequest.BodyTooLargeToRecord', {
        sessionId: this.ctx.requestSession?.sessionId ?? null,
        url: this.ctx.url?.href,
        maxRecordedBodyBytes: this.ctx.requestSession?.maxRecordedBodyBytes,
      });
    }
  }

  private useCached(): boolean {
    const cached = this.proposedResource ?? this.responseCache?.get(this.ctx.url.href);
    this.proposedResource = null;
    if (!cached) return false;
    const responseHeaders = (this.ctx.responseHeaders ??= {});
    let isLowerKeys = false;
    for (const key of Object.keys(responseHeaders)) {
      if (key.toLowerCase() === key) isLowerKeys = true;
      if (
        key.match(/^content-encoding$/i) ||
        key.match(/^transfer-encoding$/i) ||
        key.match(/^content-length$/i)
      ) {
        delete responseHeaders[key];
      }
    }
    const supplied = new Set(Object.keys(responseHeaders).map(key => key.toLowerCase()));
    for (const [key, value] of Object.entries(cached.representationHeaders)) {
      if (!supplied.has(key.toLowerCase()))
        responseHeaders[isLowerKeys ? key.toLowerCase() : key] = value;
    }
    if (cached.encoding) {
      const key = isLowerKeys ? 'content-encoding' : 'Content-Encoding';
      responseHeaders[key] = cached.encoding;
    }
    if (
      cached.contentType &&
      !responseHeaders['content-type'] &&
      !responseHeaders['Content-Type']
    ) {
      const key = isLowerKeys ? 'content-type' : 'Content-Type';
      responseHeaders[key] = cached.contentType;
    }
    const lengthKey = isLowerKeys ? 'content-length' : 'Content-Length';
    responseHeaders[lengthKey] = String(Buffer.byteLength(cached.file, 'utf8'));
    this.shouldServeCachedData = true;
    this.cachedFile = cached.file;
    return true;
  }
}

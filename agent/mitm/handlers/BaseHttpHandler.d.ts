import * as http from 'http';
import * as http2 from 'http2';
import IMitmRequestContext, { IMitmRequestStart } from '../interfaces/IMitmRequestContext';
import HttpResponseCache from '../lib/HttpResponseCache';
export default abstract class BaseHttpHandler {
    readonly context: IMitmRequestContext;
    protected abstract onError(kind: string, error: Error): void;
    protected constructor(request: IMitmRequestStart, isUpgrade: boolean, responseCache: HttpResponseCache | null);
    /** Resolves undefined when the request was intercepted, the session closed, or the request failed. */
    protected createProxyToServerRequest(): Promise<http.ClientRequest | http2.ClientHttp2Stream | undefined>;
    /**
     * Reads a request object from the context. cleanup() clears them, so work that is still running for a request
     * that already ended stops here (as a TypeError used to stop it).
     */
    protected live<K extends keyof IMitmRequestContext>(key: K): NonNullable<IMitmRequestContext[K]>;
    protected cleanup(): void;
    protected bindHttp2ErrorListeners(source: string, stream: http2.Http2Stream, session: http2.Http2Session | null): void;
}

import IMitmRequestContext, { IMitmRequestStart } from '../interfaces/IMitmRequestContext';
import HttpResponseCache from '../lib/HttpResponseCache';
import BaseHttpHandler from './BaseHttpHandler';
export default class HttpRequestHandler extends BaseHttpHandler {
    private released;
    private earlyResponse;
    protected static responseCache: HttpResponseCache;
    constructor(request: IMitmRequestStart);
    onRequest(): Promise<void>;
    protected onResponse(response: NonNullable<IMitmRequestContext['serverToProxyResponse']>, flags?: number, rawHeaders?: string[]): Promise<void>;
    protected onError(kind: string, error: Error): void;
    /**
     * Passes a server's 103 Early Hints on to Chrome, which starts fetching the hinted resources before the final
     * response (over HTTP/2 and HTTP/3; Chrome ignores them on HTTP/1.1). Without this, a website could tell from its
     * logs that the hint was never acted on (#259).
     */
    private forwardEarlyHints;
    private writeEarlyHints;
    private bindErrorListeners;
    private writeRequest;
    private writeResponseHead;
    private writeResponse;
    /**
     * Resolves once the browser can take more, so the website's body is read only as fast as the browser reads it.
     */
    private safeWriteToClient;
    private finishResponse;
    private isClientConnectionDestroyed;
    static onRequest(request: IMitmRequestStart): Promise<void>;
}

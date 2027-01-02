import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
export default class InterceptorHandler {
    static shouldIntercept(ctx: IMitmRequestContext): Promise<boolean>;
    private static handleLocalResponse;
    static getRequestDetails(ctx: Pick<IMitmRequestContext, 'method' | 'requestHeaders' | 'documentUrl'>): {
        documentUrl?: string;
        method: string;
        headers: IHttpHeaders;
    };
    /**
     * Fail a request the way a browser content blocker does: no response at all. HTTP/1.1 has no way to fail one
     * request, so the connection is closed (it carries only this request). An HTTP/2 stream is reset with CANCEL
     * (not REFUSED_STREAM, which Chrome retries).
     */
    private static failRequest;
}

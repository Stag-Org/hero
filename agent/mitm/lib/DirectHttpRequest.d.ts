import { URL } from 'url';
import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import IResourceType from '@stag-org/unblocked-specification/agent/net/IResourceType';
import OriginType from '@stag-org/unblocked-specification/agent/net/OriginType';
import RequestSession from '../handlers/RequestSession';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
export interface IDirectHttpRequestOptions {
    url: URL;
    method: string;
    /** Request headers, in the order Chrome would send them. The emulator's hooks reorder and complete them. */
    headers: IHttpHeaders;
    /** Headers to add only on an HTTP/2 connection, after the others (eg, priority). */
    http2OnlyHeaders?: IHttpHeaders;
    body?: Buffer;
    resourceType: IResourceType;
    originType: OriginType;
    hasUserGesture?: boolean;
    isUserNavigation?: boolean;
    documentUrl?: string;
    isFromRedirect?: boolean;
    previousUrl?: string;
    timeoutMs?: number;
}
export interface IDirectHttpResponse {
    context: IMitmRequestContext;
    /** The response body as the server sent it (still content-encoded). */
    body: Buffer;
}
/**
 * Sends one request from Hero itself, with no browser behind it, through a session's MITM stack: the same
 * emulator hooks (headers, HTTP/2 settings), connection pool, DNS, upstream proxy and TLS ClientHello as the
 * session's browser requests. It does not follow redirects or handle cookies: the caller does.
 */
export default class DirectHttpRequest {
    private readonly requestSession;
    private readonly options;
    static defaultTimeoutMs: number;
    readonly context: IMitmRequestContext;
    private readonly timeoutMs;
    private isDone;
    private released;
    constructor(requestSession: RequestSession, options: IDirectHttpRequestOptions);
    send(): Promise<IDirectHttpResponse>;
    private run;
    private writeRequestBody;
    private readResponseHead;
    private readResponseBody;
    private abort;
}

import { URL } from 'url';
import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import { IHttpRequestInit, IHttpResponse } from '@stag-org/hero-interfaces/IHttpRequest';
import type Session from './Session';
import { IDirectRequestCookieStore, ISameSiteContext } from './DirectRequestCookies';
/**
 * `hero.request()`: HTTP requests that Core sends with the session's identity and no tab. They go through the
 * session's MITM stack (DirectHttpRequest): the emulator's TLS ClientHello, HTTP/2 settings and header order, the
 * session's DNS, connection pool and upstream proxy. This class adds what Chrome would add around them: the
 * request headers of a navigation or a fetch(), cookies (shared with the browser both ways), redirects, and
 * decoding the body. Each request is recorded as a session resource.
 */
export default class DirectRequests {
    private readonly session;
    /** A response body that decodes (gzip, deflate, br, zstd) to more bytes than this fails the request. */
    static maxDecodedBodyBytes: number;
    private cookieStore?;
    constructor(session: Session);
    get cookies(): IDirectRequestCookieStore;
    request(url: string, init?: IHttpRequestInit): Promise<IHttpResponse>;
    /**
     * The headers Chrome would send, in its HTTP/1.1 order and spelling. The emulator's hooks put them in the
     * recorded order for the request type and protocol, and fill in the user agent, client hints and the accept
     * and accept-encoding defaults.
     */
    private buildHeaders;
    private record;
}
/** Accept-Language as Chrome writes it for a language list: "de-DE,fr" -> "de-DE,fr;q=0.9". */
export declare function getAcceptLanguage(locale: string | undefined): string;
/** Sec-Fetch-Site: the least related origin of the redirect chain, compared to the initiator. */
export declare function getFetchSite(mode: 'navigate' | 'fetch', initiatorOrigin: string | null, urlChain: URL[]): 'none' | 'same-origin' | 'same-site' | 'cross-site';
/** Which SameSite cookies Chrome sends: strict on same-site requests, lax on cross-site GET navigations. */
export declare function getSameSiteContext(mode: 'navigate' | 'fetch', method: string, initiatorOrigin: string | null, urlChain: URL[]): ISameSiteContext;
/** Referer under Chrome's default policy (strict-origin-when-cross-origin). */
export declare function getReferer(referrer: URL | null, url: URL): string | undefined;
/** Undo Content-Encoding (applied in order, so undone in reverse). */
export declare function decodeBody(body: Buffer, headers: IHttpHeaders, maxBytes?: number): Promise<Buffer>;

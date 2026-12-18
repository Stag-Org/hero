import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
/**
 * Options for `hero.request()`: an HTTP request sent from Core with the session's identity (TLS ClientHello,
 * HTTP/2 settings, Chrome's headers and order, cookies, upstream proxy), without a browser tab.
 */
export interface IHttpRequestInit {
    /** Defaults to GET. */
    method?: string;
    /**
     * Extra headers, or values that replace Hero's (eg, content-type, accept). Hero still decides the order, and
     * always sets user-agent, client hints and sec-fetch-* itself.
     */
    headers?: Record<string, string>;
    body?: string | Buffer;
    /**
     * - navigate (default): like Chrome loading a page, as if the user typed the url, or clicked a link on the
     *   `referrer` page.
     * - fetch: like `fetch()` called by a script on the `referrer` page (same-origin if there's no referrer).
     */
    mode?: 'navigate' | 'fetch';
    /** The page the request comes from. Sets Referer (per Chrome's default policy), Origin and sec-fetch-site. */
    referrer?: string;
    /** follow (default) follows up to 20 redirects, like Chrome. manual returns the redirect response. */
    redirect?: 'follow' | 'manual';
    /** Defaults to 60 seconds for the whole request, redirects included. */
    timeoutMs?: number;
}
export interface IHttpResponse {
    /** Resource id in the session database (the final request when redirects were followed). */
    id: number;
    /** The url that was requested. */
    requestedUrl: string;
    /** The url of the final response, after redirects. */
    url: string;
    /** Every url that answered with a redirect, in order. */
    redirectChain: string[];
    status: number;
    statusText: string;
    headers: IHttpHeaders;
    /** The response body, decoded (gzip, deflate, br, zstd). */
    body: Buffer;
    /** http/1.1 or h2 */
    protocol: string;
    /** The server's address, when the connection reported one. */
    remoteAddress?: string;
}

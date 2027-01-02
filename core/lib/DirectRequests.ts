import { URL } from 'url';
import * as zlib from 'zlib';
import { promisify } from 'util';
import { getPublicSuffix } from 'tough-cookie';
import TimeoutError from '@stag-org/commons/interfaces/TimeoutError';
import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import { IResourceMetaToInsert } from '../models/ResourcesTable';
import OriginType from '@stag-org/unblocked-specification/agent/net/OriginType';
import DirectHttpRequest, {
  IDirectHttpResponse,
} from '@stag-org/unblocked-agent-mitm/lib/DirectHttpRequest';
import MitmRequestContext from '@stag-org/unblocked-agent-mitm/lib/MitmRequestContext';
import { IHttpRequestInit, IHttpResponse } from '@stag-org/hero-interfaces/IHttpRequest';
import type Session from './Session';
import {
  BrowserCookieStore,
  IDirectRequestCookieStore,
  ISameSiteContext,
  MemoryCookieStore,
} from './DirectRequestCookies';

const maxRedirects = 20;
const redirectStatuses = new Set([301, 302, 303, 307, 308]);

/**
 * `hero.request()`: HTTP requests that Core sends with the session's identity and no tab. They go through the
 * session's MITM stack (DirectHttpRequest): the emulator's TLS ClientHello, HTTP/2 settings and header order, the
 * session's DNS, connection pool and upstream proxy. This class adds what Chrome would add around them: the
 * request headers of a navigation or a fetch(), cookies (shared with the browser both ways), redirects, and
 * decoding the body. Each request is recorded as a session resource.
 */
export default class DirectRequests {
  /** A response body that decodes (gzip, deflate, br, zstd) to more bytes than this fails the request. */
  public static maxDecodedBodyBytes = 100 * 1024 * 1024;

  private cookieStore?: IDirectRequestCookieStore;

  constructor(private readonly session: Session) {}

  public get cookies(): IDirectRequestCookieStore {
    if (!this.cookieStore) {
      if (this.session.browserContext) {
        this.cookieStore = new BrowserCookieStore(this.session.browserContext);
      } else {
        this.cookieStore = new MemoryCookieStore(this.session.userProfile?.cookies);
      }
    }
    return this.cookieStore;
  }

  public async request(url: string, init: IHttpRequestInit = {}): Promise<IHttpResponse> {
    const requestedUrl = new URL(url);
    assertHttpUrl(requestedUrl);
    const mode = init.mode ?? 'navigate';
    if (mode !== 'navigate' && mode !== 'fetch') {
      throw new Error(`Unknown request mode "${mode}" (use navigate or fetch)`);
    }
    const timeoutMs = init.timeoutMs ?? DirectHttpRequest.defaultTimeoutMs;
    const deadline = Date.now() + timeoutMs;
    const referrer = init.referrer ? new URL(init.referrer) : null;
    // a fetch() comes from a page. Without a referrer, act as a page on the requested origin.
    const initiatorOrigin = referrer?.origin ?? (mode === 'fetch' ? requestedUrl.origin : null);

    let method = (init.method ?? 'GET').toUpperCase();
    let body = toBuffer(init.body);
    let userHeaders = { ...(init.headers ?? {}) };
    let currentUrl = requestedUrl;
    const urlChain: URL[] = [];
    const redirectChain: string[] = [];

    for (let hop = 0; ; hop += 1) {
      urlChain.push(currentUrl);
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        throw new TimeoutError(`Timeout waiting for a response to ${method} ${requestedUrl.href}`);
      }

      const fetchSite = getFetchSite(mode, initiatorOrigin, urlChain);
      const sameSiteContext = getSameSiteContext(mode, method, initiatorOrigin, urlChain);
      const cookie = await this.cookies.getCookieHeader(currentUrl, sameSiteContext);
      const headers = this.buildHeaders({
        mode,
        method,
        url: currentUrl,
        referrer,
        initiatorOrigin,
        fetchSite,
        cookie,
        body,
        userHeaders,
      });

      const startTime = Date.now();
      const direct = new DirectHttpRequest(this.session.mitmRequestSession, {
        url: currentUrl,
        method,
        headers,
        http2OnlyHeaders: { priority: mode === 'navigate' ? 'u=0, i' : 'u=1, i' },
        body,
        resourceType: mode === 'navigate' ? 'Document' : 'Fetch',
        originType: fetchSite as OriginType,
        hasUserGesture: mode === 'navigate',
        isUserNavigation: mode === 'navigate',
        documentUrl: referrer?.href,
        isFromRedirect: hop > 0,
        previousUrl: hop > 0 ? urlChain[hop - 1].href : undefined,
        timeoutMs: remainingMs,
      });

      direct.context.hasDefaultNavigationAccept =
        mode === 'navigate' && lowerCaseKeys(userHeaders).accept === undefined;
      let response: IDirectHttpResponse;
      try {
        response = await direct.send();
      } catch (error) {
        this.record(direct.context, undefined, error as Error, startTime);
        throw error;
      }
      const { context } = response;
      const { status } = context;
      const responseHeaders = context.responseHeaders ?? {};
      if (status === undefined) {
        throw new Error(`No response status for ${method} ${currentUrl.href}`);
      }

      const setCookies = getHeaderValues(responseHeaders, 'set-cookie');
      if (setCookies.length) {
        // A top-level navigation can set cookies even when the outgoing
        // cross-site POST could not send them. Fetch keeps its site restrictions.
        await this.cookies.storeSetCookies(
          currentUrl,
          setCookies,
          mode === 'navigate' ? 'strict' : sameSiteContext,
        );
      }
      this.record(context, response.body, undefined, startTime);

      const location = context.redirectedToUrl;
      if (
        init.redirect !== 'manual' &&
        redirectStatuses.has(status) &&
        location &&
        hop < maxRedirects
      ) {
        redirectChain.push(currentUrl.href);
        const nextUrl = new URL(location);
        assertHttpUrl(nextUrl);
        // like fetch: credentials the caller set don't follow a redirect to another origin
        if (nextUrl.origin !== currentUrl.origin) {
          userHeaders = withoutHeaders(userHeaders, [
            'authorization',
            'cookie',
            'proxy-authorization',
          ]);
        }
        // like fetch: 303, and 301/302 for a POST, continue as a GET without a body
        if (
          (status === 303 && method !== 'HEAD') ||
          ((status === 301 || status === 302) && method === 'POST')
        ) {
          method = 'GET';
          body = undefined;
          userHeaders = withoutHeaders(userHeaders, [
            'content-type',
            'content-length',
            'content-encoding',
            'content-language',
            'content-location',
          ]);
        }
        currentUrl = nextUrl;
        continue;
      }
      if (
        redirectStatuses.has(status) &&
        location &&
        hop >= maxRedirects &&
        init.redirect !== 'manual'
      ) {
        throw new Error(
          `Too many redirects (over ${maxRedirects}) requesting ${requestedUrl.href}`,
        );
      }

      return {
        id: context.id,
        requestedUrl: requestedUrl.href,
        url: currentUrl.href,
        redirectChain,
        status,
        statusText: context.statusMessage ?? '',
        headers: responseHeaders,
        body: await decodeBody(response.body, responseHeaders),
        protocol: context.isServerHttp2 ? 'h2' : 'http/1.1',
        remoteAddress: context.remoteAddress,
      };
    }
  }

  /**
   * The headers Chrome would send, in its HTTP/1.1 order and spelling. The emulator's hooks put them in the
   * recorded order for the request type and protocol, and fill in the user agent, client hints and the accept
   * and accept-encoding defaults.
   */
  private buildHeaders(options: {
    mode: 'navigate' | 'fetch';
    method: string;
    url: URL;
    referrer: URL | null;
    initiatorOrigin: string | null;
    fetchSite: string;
    cookie: string;
    body: Buffer | undefined;
    userHeaders: Record<string, string>;
  }): IHttpHeaders {
    const { mode, method, url, referrer, initiatorOrigin, fetchSite, cookie, body } = options;
    const profile = this.session.emulationProfile;
    const userHeaders = lowerCaseKeys(options.userHeaders);
    const hasBody = body !== undefined || !['GET', 'HEAD'].includes(method);

    const headers: IHttpHeaders = {
      Host: url.host,
      Connection: 'keep-alive',
    };
    if (hasBody) headers['Content-Length'] = String(body?.length ?? 0);
    // Chrome sends the user-agent client hints to secure origins. The browser emulator fills in the session's values
    // and puts them where Chrome does; it doesn't add headers a request lacks (#258).
    const sendsClientHints = isPotentiallyTrustworthy(url);
    if (sendsClientHints && mode === 'navigate') {
      headers['sec-ch-ua'] = '';
      headers['sec-ch-ua-mobile'] = '?0';
      headers['sec-ch-ua-platform'] = '';
    }
    if (mode === 'navigate') headers['Upgrade-Insecure-Requests'] = '1';
    const userAgent = profile.userAgentOption?.string;
    if (!userAgent) throw new Error('The session has no user agent to send.');
    if (sendsClientHints && mode !== 'navigate') headers['sec-ch-ua-platform'] = '';
    headers['User-Agent'] = userAgent;
    if (sendsClientHints && mode !== 'navigate') {
      headers['sec-ch-ua'] = '';
      headers['sec-ch-ua-mobile'] = '?0';
    }
    if (hasBody) {
      headers['Content-Type'] =
        userHeaders['content-type'] ?? (body?.length ? 'text/plain;charset=UTF-8' : undefined);
    }
    // a navigation's Accept is the one the emulated Chrome sends: the browser emulator replaces this with it
    headers.Accept = userHeaders.accept ?? (mode === 'fetch' ? '*/*' : navigationAccept);

    // Origin: on cross-origin cors requests and on every request that isn't a GET or HEAD
    const isCrossOrigin = initiatorOrigin && initiatorOrigin !== url.origin;
    if (initiatorOrigin && (hasBody || (mode === 'fetch' && isCrossOrigin))) {
      headers.Origin = initiatorOrigin;
    } else if (hasBody && mode === 'navigate') {
      headers.Origin = 'null';
    }

    headers['Sec-Fetch-Site'] = fetchSite;
    headers['Sec-Fetch-Mode'] = mode === 'navigate' ? 'navigate' : 'cors';
    if (mode === 'navigate') headers['Sec-Fetch-User'] = '?1';
    headers['Sec-Fetch-Dest'] = mode === 'navigate' ? 'document' : 'empty';
    const referer = getReferer(referrer, url);
    if (referer) headers.Referer = referer;
    headers['Accept-Encoding'] = 'gzip, deflate, br, zstd';
    headers['Accept-Language'] = getAcceptLanguage(profile.locale);
    if (cookie) headers.Cookie = cookie;

    // the caller's own headers replace Hero's of the same name, keeping Hero's position
    const reserved = new Set([
      'host',
      'connection',
      'user-agent',
      'content-length',
      'cookie',
      'priority',
    ]);
    const byLowerName = new Map(Object.keys(headers).map(x => [x.toLowerCase(), x]));
    for (const [name, value] of Object.entries(options.userHeaders)) {
      const lower = name.toLowerCase();
      if (reserved.has(lower) || lower.startsWith('sec-')) continue;
      const existing = byLowerName.get(lower);
      if (existing) headers[existing] = value;
      else headers[name] = value;
    }

    for (const [key, value] of Object.entries(headers)) {
      if (value === undefined || value === null) delete headers[key];
    }
    return headers;
  }

  private record(
    context: IDirectHttpResponse['context'] | undefined,
    body: Buffer | undefined,
    error: Error | undefined,
    startTime: number,
  ): void {
    const session = this.session;
    if (!session.db || !context) return;
    const event = MitmRequestContext.toEmittedResource(context);
    const meta: IResourceMetaToInsert = {
      id: context.id,
      tabId: undefined,
      frameId: undefined,
      url: context.url.href,
      type: context.resourceType,
      documentUrl: context.documentUrl,
      isRedirect: !!context.redirectedToUrl,
      receivedAtCommandId: session.commands?.lastId,
      request: {
        url: context.url.href,
        method: context.method,
        headers: context.requestHeaders,
        timestamp: context.requestTime ?? startTime,
        postDataTooLargeToRecord: context.requestPostDataTooLargeToRecord,
      },
    };
    if (context.status) {
      meta.response = {
        ...event.response,
        url: context.url.href,
      };
    }
    if (body && body.length > session.mitmRequestSession.maxRecordedBodyBytes) {
      if (meta.response) meta.response.bodyTooLargeToRecord = true;
      body = undefined;
    }
    session.db.resources.insert(
      undefined,
      meta,
      context.requestPostData,
      body,
      event as any,
      error,
    );
  }
}

/** Accept-Language as Chrome writes it for a language list: "de-DE,fr" -> "de-DE,fr;q=0.9". */
export function getAcceptLanguage(locale: string | undefined): string {
  const languages = (locale || 'en-US')
    .split(',')
    .map(x => x.split(';')[0].trim())
    .filter(Boolean);
  let q = 10;
  return languages
    .map((language, index) => {
      if (index === 0) return language;
      if (q > 1) q -= 1;
      return `${language};q=0.${q}`;
    })
    .join(',');
}

/** Sec-Fetch-Site: the least related origin of the redirect chain, compared to the initiator. */
export function getFetchSite(
  mode: 'navigate' | 'fetch',
  initiatorOrigin: string | null,
  urlChain: URL[],
): 'none' | 'same-origin' | 'same-site' | 'cross-site' {
  // a navigation the user started (typed url) stays "none" through redirects. A fetch always has an initiator.
  if (!initiatorOrigin) return 'none';
  const initiator = new URL(initiatorOrigin);
  let value: 'same-origin' | 'same-site' | 'cross-site' = 'same-origin';
  for (const url of urlChain) {
    if (url.origin === initiator.origin) continue;
    if (isSameSite(initiator, url)) value = 'same-site';
    else return 'cross-site';
  }
  return value;
}

/** Which SameSite cookies Chrome sends: strict on same-site requests, lax on cross-site GET navigations. */
export function getSameSiteContext(
  mode: 'navigate' | 'fetch',
  method: string,
  initiatorOrigin: string | null,
  urlChain: URL[],
): ISameSiteContext {
  if (!initiatorOrigin) {
    if (mode === 'navigate') return 'strict';
  }
  const initiator = new URL(initiatorOrigin ?? urlChain[0].origin);
  const isSameSiteChain = urlChain.every(url => isSameSite(initiator, url));
  if (isSameSiteChain) return 'strict';
  if (mode === 'navigate' && ['GET', 'HEAD'].includes(method)) return 'lax';
  return 'none';
}

/** Referer under Chrome's default policy (strict-origin-when-cross-origin). */
export function getReferer(referrer: URL | null, url: URL): string | undefined {
  if (!referrer || (referrer.protocol !== 'http:' && referrer.protocol !== 'https:')) return;
  if (referrer.protocol === 'https:' && url.protocol === 'http:') return;
  if (referrer.origin === url.origin) {
    const full = new URL(referrer.href);
    full.hash = '';
    full.username = '';
    full.password = '';
    return full.href;
  }
  return `${referrer.origin}/`;
}

const navigationAccept =
  'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7';

// https, or a local host (Chrome treats both as secure contexts)
function isPotentiallyTrustworthy(url: URL): boolean {
  if (url.protocol === 'https:' || url.protocol === 'wss:') return true;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  return (
    host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host.startsWith('127.')
  );
}

function isSameSite(a: URL, b: URL): boolean {
  if (a.protocol !== b.protocol) return false;
  return registrableDomain(a.hostname) === registrableDomain(b.hostname);
}

function registrableDomain(hostname: string): string {
  const host = hostname.replace(/^\[|\]$/g, '');
  return getPublicSuffix(host, { allowSpecialUseDomain: true, ignoreError: true }) ?? host;
}

function getHeaderValues(headers: IHttpHeaders, name: string): string[] {
  const values: string[] = [];
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (key.toLowerCase() !== name) continue;
    if (Array.isArray(value)) values.push(...value);
    else if (value !== undefined && value !== null) values.push(String(value));
  }
  return values;
}

function lowerCaseKeys(headers: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) result[key.toLowerCase()] = value;
  return result;
}

function withoutHeaders(headers: Record<string, string>, names: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (!names.includes(key.toLowerCase())) result[key] = value;
  }
  return result;
}

function assertHttpUrl(url: URL): void {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`hero.request only supports http and https urls (${url.protocol})`);
  }
}

function toBuffer(body: IHttpRequestInit['body']): Buffer | undefined {
  if (body === undefined || body === null) return undefined;
  if (Buffer.isBuffer(body)) return body;
  if ((body as any) instanceof Uint8Array) return Buffer.from(body as any);
  return Buffer.from(String(body), 'utf8');
}

const gunzip = promisify(zlib.gunzip);
const inflate = promisify(zlib.inflate);
const inflateRaw = promisify(zlib.inflateRaw);
const brotliDecompress = promisify(zlib.brotliDecompress);
const zstdDecompress = (zlib as any).zstdDecompress
  ? promisify((zlib as any).zstdDecompress as typeof zlib.gunzip)
  : null;

/** Undo Content-Encoding (applied in order, so undone in reverse). */
export async function decodeBody(
  body: Buffer,
  headers: IHttpHeaders,
  maxBytes = DirectRequests.maxDecodedBodyBytes,
): Promise<Buffer> {
  if (!body?.length) return body ?? Buffer.alloc(0);
  const encodings = getHeaderValues(headers, 'content-encoding')
    .join(',')
    .split(',')
    .map(x => x.trim().toLowerCase())
    .filter(x => x && x !== 'identity');
  const options = { maxOutputLength: maxBytes };
  let decoded = body;
  try {
    for (const encoding of encodings.reverse()) {
      if (encoding === 'gzip' || encoding === 'x-gzip') {
        decoded = await gunzip(decoded, { ...options, finishFlush: zlib.constants.Z_SYNC_FLUSH });
      } else if (encoding === 'deflate') {
        // servers send both zlib-wrapped and raw deflate. Chrome accepts both.
        decoded = await inflate(decoded, options).catch(error => {
          if (error.code === 'ERR_BUFFER_TOO_LARGE') throw error;
          return inflateRaw(decoded, options);
        });
      } else if (encoding === 'br') {
        decoded = await brotliDecompress(decoded, options);
      } else if (encoding === 'zstd') {
        if (!zstdDecompress) {
          throw new Error(
            'The response is zstd-encoded, which needs Node.js 22.15 or newer to decode.',
          );
        }
        decoded = await zstdDecompress(decoded, options);
      } else {
        throw new Error(`Unknown Content-Encoding "${encoding}"`);
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ERR_BUFFER_TOO_LARGE') throw error;
    throw new Error(
      `The response body decodes to more than ${maxBytes} bytes (DirectRequests.maxDecodedBodyBytes).`,
    );
  }
  return decoded;
}

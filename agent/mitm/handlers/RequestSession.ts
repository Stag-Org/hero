import * as http from 'http';
import { randomBytes } from 'crypto';
import IResolvablePromise from '@stag-org/commons/interfaces/IResolvablePromise';
import { createPromise } from '@stag-org/commons/lib/utils';
import IResourceType from '@stag-org/unblocked-specification/agent/net/IResourceType';
import IHttpResourceLoadDetails from '@stag-org/unblocked-specification/agent/net/IHttpResourceLoadDetails';
import IResourceRequest from '@stag-org/unblocked-specification/agent/net/IResourceRequest';
import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import * as http2 from 'http2';
import IResourceResponse from '@stag-org/unblocked-specification/agent/net/IResourceResponse';
import * as net from 'net';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import MitmSocket from '@stag-org/unblocked-agent-mitm-socket/index';
import { URL } from 'url';
import {
  IBrowserContextHooks,
  INetworkHooks,
} from '@stag-org/unblocked-specification/agent/hooks/IHooks';
import {
  IInterceptDecision,
  IInterceptRequestDetails,
} from '@stag-org/unblocked-specification/agent/hooks/INetworkHooks';
import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import MitmRequestAgent from '../lib/MitmRequestAgent';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
import { Dns } from '../lib/Dns';
import ResourceState from '../interfaces/ResourceState';
import IBrowserRequestMatcher from '../interfaces/IBrowserRequestMatcher';
import env from '../env';

export default class RequestSession
  extends TypedEventEmitter<IRequestSessionEvents>
  implements IBrowserContextHooks
{
  public websocketBrowserResourceIds: {
    [headersHash: string]: IResolvablePromise<string>;
  } = {};

  public isClosing = false;
  public interceptorHandlers: {
    types?: IResourceType[];
    urls?: (string | RegExp)[];
    handlerFn?: INetworkHooks['handleInterceptedRequest'];
    hasParsed?: boolean;
  }[] = [];

  public requestAgent: MitmRequestAgent;
  public redirectsByRedirectedUrl: {
    [requestedUrl: string]: {
      url: string;
      redirectChain: string[];
      responseTime?: number;
    }[];
  } = {};

  public respondWithHttpErrorStacks = true;
  /**
   * The most bytes of a request or response body that this session's records keep (ULX_MITM_MAX_RECORDED_BODY_BYTES,
   * 32 MiB by default). A larger body still reaches the browser or the website, but none of it is kept: its resource
   * has no body, and is marked bodyTooLargeToRecord (postDataTooLargeToRecord for a request body).
   */
  public maxRecordedBodyBytes = env.maxRecordedBodyBytes;

  // use this to bypass the mitm and just return a dummy response (ie for UserProfile setup)
  public bypassAllWithEmptyResponse?: boolean;
  // Refuse every CONNECT for this session, without contacting the site (ie while a UserProfile's
  // storage is installed: Chrome preconnects to each stored origin, and checking whether the site
  // speaks HTTP/2 would open a connection to it)
  public refuseConnects?: boolean;
  public bypassResourceRegistrationForHost?: URL;
  public browserRequestMatcher?: IBrowserRequestMatcher;
  public logger: IBoundLog;

  public readonly hooks: INetworkHooks[] = [];
  // what a client presents to the MITM proxy to use this session (see getProxyCredentials)
  public readonly proxyPassword = randomBytes(16).toString('hex');

  private readonly dns: Dns;
  private events = new EventSubscriber();

  constructor(
    readonly sessionId: string,
    hooks: INetworkHooks,
    logger: IBoundLog,
    public upstreamProxyUrl?: string,
    public upstreamProxyUseSystemDns?: boolean,
    public allowInsecureCertificates?: boolean,
  ) {
    super();
    this.logger = logger.createChild(module);
    if (hooks) this.hook(hooks);
    this.requestAgent = new MitmRequestAgent(this);
    this.dns = new Dns(this);
  }

  public hook(hooks: INetworkHooks): void {
    this.hooks.push(hooks);
  }

  private previousRedirect(resource: IHttpResourceLoadDetails) {
    const key = resource.url.href.split('#', 1)[0];
    const entries = this.redirectsByRedirectedUrl[key];
    if (!entries) return;
    let latest: (typeof entries)[number] | undefined;
    for (const entry of entries) {
      if (entry.responseTime === undefined) continue;
      const age = resource.requestTime - entry.responseTime;
      if (age >= 0 && age < 5000 && entry.responseTime >= (latest?.responseTime ?? 0))
        latest = entry;
    }
    return latest;
  }

  public lookupSourceRedirect(resource: IHttpResourceLoadDetails): void {
    const redirect = this.previousRedirect(resource);
    resource.isFromRedirect = !!redirect;
    if (redirect) {
      resource.previousUrl = redirect.url;
      resource.firstRedirectingUrl = redirect.redirectChain.at(-1) ?? redirect.url;
    }
  }

  public trackResourceRedirects(resource: IHttpResourceLoadDetails): void {
    if (!resource.redirectedToUrl) return;
    // Resolve the predecessor before inserting a potential self-redirect.
    const previous = this.previousRedirect(resource);
    const key = resource.redirectedToUrl.split('#', 1)[0];
    const history = (this.redirectsByRedirectedUrl[key] ??= []);
    history.push({
      url: resource.url.href,
      responseTime: resource.responseTime,
      redirectChain: previous ? [previous.url, ...previous.redirectChain] : [],
    });
  }

  // NOTE: must change names from plugin callbacks or it will loop back here
  public async willSendHttpRequestBody(context: IMitmRequestContext): Promise<void> {
    for (const hook of this.hooks) {
      await hook.beforeHttpRequestBody?.(context);
    }
  }

  public async willSendHttpResponse(context: IMitmRequestContext): Promise<void> {
    context.setState(ResourceState.EmulationWillSendResponse);

    if (context.resourceType === 'Document' && context.status === 200) {
      for (const hook of this.hooks) {
        await hook.websiteHasFirstPartyInteraction?.(context.url);
      }
    }
    for (const hook of this.hooks) {
      await hook.beforeHttpResponse?.(context);
    }
  }

  public async willSendHttpResponseBody(context: IMitmRequestContext): Promise<void> {
    for (const hook of this.hooks) {
      await hook.beforeHttpResponseBody?.(context);
    }
  }

  public async didSendHttpResponse(context: IMitmRequestContext): Promise<void> {
    for (const hook of this.hooks) {
      await hook.afterHttpResponse?.(context);
    }
  }

  /** The IP to connect to, the host itself, or null when every cached record for it expired. */
  public async lookupDns(host: string): Promise<string | null> {
    if (this.dns && !this.isClosing) {
      try {
        return await this.dns.lookupIp(host);
      } catch (error) {
        this.logger.info('DnsLookup.Error', {
          error,
        });
        // if fails, pass through to returning host untouched
      }
    }
    return Promise.resolve(host);
  }

  public getProxyCredentials(): string {
    return `ulixee:${this.proxyPassword}`;
  }

  public close(): void {
    if (this.isClosing) return;
    const logid = this.logger.stats('MitmRequestSession.Closing');
    this.isClosing = true;
    const errors: Error[] = [];
    this.events.close();
    this.browserRequestMatcher?.cancelPending();
    this.browserRequestMatcher = undefined;
    try {
      this.requestAgent.close();
    } catch (err) {
      errors.push(err as Error);
    }
    try {
      this.dns.close();
    } catch (err) {
      errors.push(err as Error);
    }
    this.logger.stats('MitmRequestSession.Closed', { parentLogId: logid, errors });

    setImmediate(() => {
      this.emit('close');
      this.removeAllListeners();
    });
  }

  public async willInterceptRequest(
    url: URL,
    resourceType?: IResourceType,
    request?: IInterceptRequestDetails,
  ): Promise<boolean | IInterceptDecision> {
    for (const hook of this.hooks) {
      const decision = await hook.shouldInterceptRequest?.(url, resourceType, request);
      if (decision) return decision;
    }

    for (const handler of this.interceptorHandlers) {
      if (matchesType(handler.types, resourceType, url)) return true;
      if (!handler.urls) continue;
      if (!handler.hasParsed) {
        handler.urls = handler.urls.map(x => {
          if (typeof x === 'string') return stringToRegex(x);
          return x;
        });
        handler.hasParsed = true;
      }
      for (const blockedUrlFragment of handler.urls) {
        if (url.href.match(blockedUrlFragment)) {
          return true;
        }
      }
    }
    return false;
  }

  public async didHandleInterceptResponse(
    ctx: IMitmRequestContext,
    request: http.IncomingMessage | http2.Http2ServerRequest,
    response: http.ServerResponse | http2.Http2ServerResponse,
  ): Promise<boolean> {
    const url = ctx.url.href;
    for (const hook of this.hooks) {
      if (await hook.handleInterceptedRequest?.(ctx.url, ctx.resourceType, request, response)) {
        return true;
      }
    }

    for (const handler of this.interceptorHandlers) {
      const resourceType = ctx.resourceType;
      const isMatch =
        matchesType(handler.types, resourceType, ctx.url) || handler.urls?.some(x => url.match(x));
      if (
        isMatch &&
        handler.handlerFn &&
        (await handler.handlerFn(ctx.url, ctx.resourceType, request, response))
      ) {
        return true;
      }
    }
    return false;
  }

  /////// / BROWSER HOOKS ///////////////////////////////////////////////////////////////////////////////////////////////

  public onNewPage(page: IPage): Promise<void> {
    this.events.on(page, 'websocket-handshake', this.registerWebsocketHeaders.bind(this));
    this.events.on(page, 'navigation-response', this.recordDocumentUserActivity.bind(this));
    return Promise.resolve();
  }

  public async recordDocumentUserActivity(event: { url: string }): Promise<void> {
    for (const hook of this.hooks) {
      try {
        await hook.websiteHasFirstPartyInteraction?.(new URL(event.url));
      } catch (error) {
        // Navigation notifications have no awaiting caller.
        this.logger.warn('DocumentUserActivity.failed', { error });
      }
    }
  }

  /////// Websockets ///////////////////////////////////////////////////////////

  public getWebsocketUpgradeRequestId(headers: IHttpHeaders): Promise<string> {
    const key = this.getWebsocketHeadersKey(headers);

    this.websocketBrowserResourceIds[key] ??= createPromise<string>(30e3);
    return this.websocketBrowserResourceIds[key].promise;
  }

  public registerWebsocketHeaders(message: {
    browserRequestId: string;
    headers: IHttpHeaders;
  }): void {
    const key = this.getWebsocketHeadersKey(message.headers);

    this.websocketBrowserResourceIds[key] ??= createPromise<string>();
    this.websocketBrowserResourceIds[key].resolve(message.browserRequestId);
  }

  private getWebsocketHeadersKey(headers: IHttpHeaders): string {
    let websocketKey: string | undefined;
    let host: string | undefined;
    for (const key of Object.keys(headers)) {
      const lowerKey = key.toLowerCase();
      if (lowerKey === 'sec-websocket-key') websocketKey = headers[key] as string;
      if (lowerKey === 'host') host = headers[key] as string;
    }
    return [host, websocketKey].join(',');
  }

  public static sendNeedsAuth(socket: net.Socket): void {
    socket.end(
      'HTTP/1.1 407 Proxy Authentication Required\r\n' +
        'Proxy-Authenticate: Basic realm="agent"\r\n\r\n',
    );
  }
}

interface IRequestSessionEvents {
  close: void;
  response: IRequestSessionResponseEvent;
  request: IRequestSessionRequestEvent;
  'http-error': IRequestSessionHttpErrorEvent;
  'resource-state': IResourceStateChangeEvent;
  'socket-connect': ISocketEvent;
  'socket-close': ISocketEvent;
}

export interface ISocketEvent {
  socket: MitmSocket;
}

export interface IResourceStateChangeEvent {
  context: IMitmRequestContext;
  state: ResourceState;
}

export interface IRequestSessionResponseEvent extends IRequestSessionRequestEvent {
  browserRequestId: string;
  frameId: number;
  response: IResourceResponse;
  wasCached: boolean;
  dnsResolvedIp?: string;
  resourceType: IResourceType;
  responseOriginalHeaders?: IHttpHeaders;
  // null when the browser loaded a resource and had no body for it
  body: Buffer | null;
  redirectedToUrl?: string;
  executionMillis: number;
  browserBlockedReason?: string;
  browserCanceled?: boolean;
  blockedBy?: string;
}

export interface IRequestSessionRequestEvent {
  id: number;
  url: URL;
  request: IResourceRequest;
  postData: Buffer;
  documentUrl: string;
  serverAlpn: string;
  protocol: string;
  socketId: number;
  isHttp2Push: boolean;
  wasIntercepted: boolean;
  originalHeaders: IHttpHeaders;
  localAddress: string;
}

export interface IRequestSessionHttpErrorEvent {
  request: IRequestSessionResponseEvent;
  error: Error;
}

export function stringToRegex(str: string): RegExp {
  // every * is a wildcard (leading, mid-path or trailing); everything else matches literally (#195)
  const escaped = str.replace(/[-[/\]{}()*+?.,\\^$|#\s]/g, '\\$&').replace(/\\\*/g, '.*');
  return new RegExp(escaped);
}

function matchesType(
  types: IResourceType[] | undefined,
  type: IResourceType | undefined,
  url: URL,
): boolean {
  if (!types) return false;
  if (type && types.includes(type)) return true;
  // Chrome reports favicons as Image or Other. Preserve the original type for other hooks.
  return (
    types.includes('Ico') &&
    (!type || type === 'Image' || type === 'Other') &&
    /\.ico$/i.test(url.pathname)
  );
}

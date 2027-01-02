import * as http from 'http';
import IResolvablePromise from '@stag-org/commons/interfaces/IResolvablePromise';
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
import { IBrowserContextHooks, INetworkHooks } from '@stag-org/unblocked-specification/agent/hooks/IHooks';
import { IInterceptDecision, IInterceptRequestDetails } from '@stag-org/unblocked-specification/agent/hooks/INetworkHooks';
import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import MitmRequestAgent from '../lib/MitmRequestAgent';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';
import ResourceState from '../interfaces/ResourceState';
import IBrowserRequestMatcher from '../interfaces/IBrowserRequestMatcher';
export default class RequestSession extends TypedEventEmitter<IRequestSessionEvents> implements IBrowserContextHooks {
    readonly sessionId: string;
    upstreamProxyUrl?: string;
    upstreamProxyUseSystemDns?: boolean;
    allowInsecureCertificates?: boolean;
    websocketBrowserResourceIds: {
        [headersHash: string]: IResolvablePromise<string>;
    };
    isClosing: boolean;
    interceptorHandlers: {
        types?: IResourceType[];
        urls?: (string | RegExp)[];
        handlerFn?: INetworkHooks['handleInterceptedRequest'];
        hasParsed?: boolean;
    }[];
    requestAgent: MitmRequestAgent;
    redirectsByRedirectedUrl: {
        [requestedUrl: string]: {
            url: string;
            redirectChain: string[];
            responseTime?: number;
        }[];
    };
    respondWithHttpErrorStacks: boolean;
    /**
     * The most bytes of a request or response body that this session's records keep (ULX_MITM_MAX_RECORDED_BODY_BYTES,
     * 32 MiB by default). A larger body still reaches the browser or the website, but none of it is kept: its resource
     * has no body, and is marked bodyTooLargeToRecord (postDataTooLargeToRecord for a request body).
     */
    maxRecordedBodyBytes: number;
    bypassAllWithEmptyResponse?: boolean;
    refuseConnects?: boolean;
    bypassResourceRegistrationForHost?: URL;
    browserRequestMatcher?: IBrowserRequestMatcher;
    logger: IBoundLog;
    readonly hooks: INetworkHooks[];
    readonly proxyPassword: string;
    private readonly dns;
    private events;
    constructor(sessionId: string, hooks: INetworkHooks, logger: IBoundLog, upstreamProxyUrl?: string, upstreamProxyUseSystemDns?: boolean, allowInsecureCertificates?: boolean);
    hook(hooks: INetworkHooks): void;
    private previousRedirect;
    lookupSourceRedirect(resource: IHttpResourceLoadDetails): void;
    trackResourceRedirects(resource: IHttpResourceLoadDetails): void;
    willSendHttpRequestBody(context: IMitmRequestContext): Promise<void>;
    willSendHttpResponse(context: IMitmRequestContext): Promise<void>;
    willSendHttpResponseBody(context: IMitmRequestContext): Promise<void>;
    didSendHttpResponse(context: IMitmRequestContext): Promise<void>;
    /** The IP to connect to, the host itself, or null when every cached record for it expired. */
    lookupDns(host: string): Promise<string | null>;
    getProxyCredentials(): string;
    close(): void;
    willInterceptRequest(url: URL, resourceType?: IResourceType, request?: IInterceptRequestDetails): Promise<boolean | IInterceptDecision>;
    didHandleInterceptResponse(ctx: IMitmRequestContext, request: http.IncomingMessage | http2.Http2ServerRequest, response: http.ServerResponse | http2.Http2ServerResponse): Promise<boolean>;
    onNewPage(page: IPage): Promise<void>;
    recordDocumentUserActivity(event: {
        url: string;
    }): Promise<void>;
    getWebsocketUpgradeRequestId(headers: IHttpHeaders): Promise<string>;
    registerWebsocketHeaders(message: {
        browserRequestId: string;
        headers: IHttpHeaders;
    }): void;
    private getWebsocketHeadersKey;
    static sendNeedsAuth(socket: net.Socket): void;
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
export declare function stringToRegex(str: string): RegExp;
export {};

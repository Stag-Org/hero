import { IUpstreamProxyConnectError } from '@stag-org/unblocked-specification/agent/net/UpstreamProxyErrors';
import RequestSession, { IRequestSessionHttpErrorEvent, IRequestSessionRequestEvent, IRequestSessionResponseEvent } from '@stag-org/unblocked-agent-mitm/handlers/RequestSession';
import IResourceMeta from '@stag-org/unblocked-specification/agent/net/IResourceMeta';
import { IBrowserResourceRequest } from '@stag-org/unblocked-specification/agent/browser/IBrowserNetworkEvents';
import { ICookie } from '@stag-org/unblocked-specification/agent/net/ICookie';
import { IPageEvents } from '@stag-org/unblocked-specification/agent/browser/IPage';
import IHttpResourceLoadDetails from '@stag-org/unblocked-specification/agent/net/IHttpResourceLoadDetails';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import IBrowserRequestMatcher from '@stag-org/unblocked-agent-mitm/interfaces/IBrowserRequestMatcher';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import IMitmRequestContext from '@stag-org/unblocked-agent-mitm/interfaces/IMitmRequestContext';
import { IMitmRequestPendingBrowserRequest, IResourceEvents } from '../interfaces/IResourceEvents';
import BrowserContext from './BrowserContext';
export default class Resources extends TypedEventEmitter<IResourceEvents> implements IBrowserRequestMatcher {
    private browserContext;
    readonly browserRequestIdToResources: Map<string, IResourceMeta[]>;
    hasRegisteredMitm: boolean;
    isCollecting: boolean;
    keepResourceBodies: boolean;
    readonly resourcesById: Map<number, IResourceMeta>;
    readonly cookiesByDomain: Map<string, Record<string, ICookie>>;
    protected logger: IBoundLog;
    private readonly navigationTimeouts;
    private readonly browserRequestIdToTabId;
    private readonly mitmErrorsByUrl;
    private readonly mitmRequestsPendingBrowserRequest;
    private lastUpstreamProxyError?;
    private events;
    constructor(browserContext: BrowserContext);
    getForTab(tabId: number): IResourceMeta[];
    get(id: number): IResourceMeta | undefined;
    onWebsocketHandshake(tabId: number, event: IPageEvents['websocket-handshake']): void;
    connectToMitm(requestSession: RequestSession): void;
    beforeHttpResponse(resource: IHttpResourceLoadDetails): Promise<any>;
    setNavigationConnectTimeoutMs(url: string, timeoutMs: number): () => void;
    cleanup(): void;
    /**
     * The last error caused by the session's upstream proxy (unreachable, refused or rejected the
     * request) at or after the given time, if any.
     */
    getUpstreamProxyErrorSince(timestamp: number): IUpstreamProxyConnectError | undefined;
    cancelPending(): void;
    getBrowserRequestTabId(browserRequestId: string | undefined): number | undefined;
    getBrowserRequestLatestResource(browserRequestId: string | undefined): IResourceMeta | undefined;
    trackBrowserRequestToResourceId(browserRequestId: string | undefined, resource: IResourceMeta): void;
    createNewResourceIfUnseen(tabId: number, frameId: number, resourceRequest: IBrowserResourceRequest, getBody: () => Promise<Buffer | null>): Promise<IResourceMeta | undefined>;
    onBrowserWillRequest(tabId: number, frameId: number, resource: IBrowserResourceRequest): IMitmRequestPendingBrowserRequest | undefined;
    onBrowserDidRequest(tabId: number, frameId: number | undefined, resource: IBrowserResourceRequest): void;
    onBrowserResourceLoaded(tabId: number, resource: IBrowserResourceRequest): boolean;
    onBrowserRequestFailed(tabId: number, frameId: number | undefined, resource: IBrowserResourceRequest, loadError: Error): IResourceMeta | undefined;
    resolveBrowserRequest(mitmResource: IHttpResourceLoadDetails): void;
    determineResourceType(mitmResource: IHttpResourceLoadDetails): void;
    onInitialize(resource: IMitmRequestContext): void;
    protected onMitmResponse(event: IRequestSessionResponseEvent): void;
    protected onMitmError(event: IRequestSessionHttpErrorEvent): void;
    protected onMitmRequest(request: IRequestSessionRequestEvent): void;
    protected onMitmRequestError(tabId: number | undefined, event: IRequestSessionHttpErrorEvent, error: Error): IResourceMeta | undefined;
    private requestIsResolved;
    private record;
    private emitBrowserRequestFailed;
    private updatePendingResource;
    private createPendingResource;
    private findMatchingRequest;
    private matchesMitmError;
    private resourceEventToMeta;
    private recordCookies;
    static translateResourceError(resource: IBrowserResourceRequest): Error;
}

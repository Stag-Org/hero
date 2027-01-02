import IHttpResourceLoadDetails from '../net/IHttpResourceLoadDetails';
import Protocol from 'devtools-protocol';
import RequestWillBeSentEvent = Protocol.Network.RequestWillBeSentEvent;

export declare type IBrowserResourceRequest = Omit<
  IHttpResourceLoadDetails,
  | 'requestTrailers'
  | 'responseTrailers'
  | 'requestOriginalHeaders'
  | 'responseOriginalHeaders'
  | 'browserRequestId'
> & {
  // Chrome's request id: every request the browser reports has one
  browserRequestId: string;
  frameId?: string;
  redirectedFromUrl?: string;
  /** Fulfilled locally by the browser request interceptor. */
  browserFulfilled?: boolean;
};

export interface IBrowserNetworkEvents {
  'navigation-response': {
    browserRequestId: string;
    // Chrome leaves these out for some responses
    frameId?: string;
    status: number;
    location?: string;
    url?: string;
    loaderId: string;
    timestamp?: number;
  };
  'websocket-frame': {
    browserRequestId: string;
    message: string | Buffer;
    isFromServer: boolean;
    timestamp: number;
  };
  'websocket-handshake': {
    browserRequestId: string;
    headers: { [key: string]: string };
  };
  'resource-will-be-requested': {
    resource: IBrowserResourceRequest;
    redirectedFromUrl: string;
    isDocumentNavigation: boolean;
    frameId: string;
    loaderId?: string;
  };
  'resource-was-requested': {
    resource: IBrowserResourceRequest;
    redirectedFromUrl: string;
    isDocumentNavigation: boolean;
    frameId: string;
    loaderId?: string;
  };
  'resource-loaded': {
    resource: IBrowserResourceRequest;
    frameId?: string;
    loaderId?: string;
    body(): Promise<Buffer | null>;
  };
  'resource-failed': {
    resource: IBrowserResourceRequest;
  };
  // Special internal network request, used to communicate internal data
  'internal-request': {
    request: Pick<RequestWillBeSentEvent, 'request' | 'frameId'>;
  };
}

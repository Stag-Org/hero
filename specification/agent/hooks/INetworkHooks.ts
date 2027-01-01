import { URL } from 'url';
import * as http from 'http';
import * as http2 from 'http2';
import IDnsSettings from '../net/IDnsSettings';
import ITcpSettings from '../net/ITcpSettings';
import IHttpSocketAgent from '../net/IHttpSocketAgent';
import IHttpResourceLoadDetails from '../net/IHttpResourceLoadDetails';
import IHttp2ConnectSettings from '../net/IHttp2ConnectSettings';
import ITlsSettings from '../net/ITlsSettings';
import IResourceType from '../net/IResourceType';
import IHttpHeaders from '../net/IHttpHeaders';

export default interface INetworkHooks {
  onDnsConfiguration?(settings: IDnsSettings): void;

  onTcpConfiguration?(settings: ITcpSettings): void;

  onTlsConfiguration?(settings: ITlsSettings): void;

  // agent is null when the session runs without the MITM proxy (disableMitm)
  onHttpAgentInitialized?(agent: IHttpSocketAgent | null): Promise<any> | void;

  onHttp2SessionConnect?(
    request: IHttpResourceLoadDetails,
    settings: IHttp2ConnectSettings,
  ): Promise<any> | void;

  /**
   * Return true (or an IInterceptDecision) to stop a request before it goes upstream. `request` carries the
   * method and the headers the browser sent (Referer, Origin, Sec-Fetch-*), when they are known.
   */
  shouldInterceptRequest?(
    url: URL,
    resourceTypeIfKnown?: IResourceType,
    request?: IInterceptRequestDetails,
  ): Promise<boolean | IInterceptDecision> | boolean | IInterceptDecision;

  handleInterceptedRequest?(
    url: URL,
    // undefined when the request was intercepted before its type was known
    type: IResourceType | undefined,
    request: http.IncomingMessage | http2.Http2ServerRequest,
    response: http.ServerResponse | http2.Http2ServerResponse,
  ): Promise<boolean> | boolean;

  beforeHttpRequest?(request: IHttpResourceLoadDetails): Promise<any> | void;
  beforeHttpRequestBody?(request: IHttpResourceLoadDetails): Promise<any> | void;
  beforeHttpResponse?(resource: IHttpResourceLoadDetails): Promise<any> | void;
  beforeHttpResponseBody?(response: IHttpResourceLoadDetails): Promise<any> | void;
  afterHttpResponse?(resource: IHttpResourceLoadDetails): Promise<any> | void;
  websiteHasFirstPartyInteraction?(url: URL): Promise<any> | void; // needed for implementing first-party cookies
}

export interface IInterceptRequestDetails {
  /** Document reported by the browser when available. */
  documentUrl?: string;
  method?: string;
  /** The request headers, with lower-case names. */
  headers?: IHttpHeaders;
}

export interface IInterceptDecision {
  /** Recorded on the resource as `blockedBy`, eg the filter-list rule that matched. */
  blockedBy?: string;
  /**
   * Fail the request without a response (the connection is closed, or the HTTP/2 stream is reset), the way a
   * browser content blocker fails it: a script or image fires `onerror` and `fetch` rejects. Without it the request
   * gets an empty `200` response.
   */
  failRequest?: boolean;
}

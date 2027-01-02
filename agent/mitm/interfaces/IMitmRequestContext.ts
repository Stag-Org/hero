import * as http from 'http';
import * as http2 from 'http2';
import IHttpHeaders from '@stag-org/unblocked-specification/agent/net/IHttpHeaders';
import IHttpResourceLoadDetails from '@stag-org/unblocked-specification/agent/net/IHttpResourceLoadDetails';
import MitmSocket from '@stag-org/unblocked-agent-mitm-socket';
import RequestSession from '../handlers/RequestSession';
import CacheHandler from '../handlers/CacheHandler';
import ResourceState from './ResourceState';

export default interface IMitmRequestContext extends IHttpResourceLoadDetails {
  connectTimeoutMillis?: number;
  /** A direct request may expire during socket assignment or a hook. */
  requestCanceled?: boolean;
  // null for requests the browser made without the proxy, and after the request is cleaned up
  clientToProxyRequest: http.IncomingMessage | http2.Http2ServerRequest | null;
  cacheHandler: CacheHandler | null;
  didInterceptResource: boolean;
  didFailIntercept?: boolean;
  /** Why a network hook blocked the request (eg, the filter-list rule that matched). */
  blockedBy?: string;
  /** The request body was larger than the session's maxRecordedBodyBytes, so requestPostData was not kept. */
  requestPostDataTooLargeToRecord?: boolean;
  proxyToClientResponse?: http.ServerResponse | http2.Http2ServerResponse;
  proxyToServerRequest?: http.ClientRequest | http2.ClientHttp2Stream;
  serverToProxyResponse?: http.IncomingMessage | http2.ClientHttp2Stream;
  requestSession?: RequestSession;
  proxyToServerMitmSocket?: MitmSocket;
  stateChanges: Map<ResourceState, Date>;
  /**
   * Headers a direct request (DirectHttpRequest) adds only when the connection is HTTP/2, after the emulator has
   * ordered the rest. Chrome sends `priority` only over HTTP/2, last.
   */
  http2OnlyRequestHeaders?: IHttpHeaders;
  setState(state: ResourceState): void;
}

/** What a proxy handler starts from: a request the browser sent through the proxy, in a live session. */
export interface IMitmRequestStart {
  requestSession: RequestSession;
  isSSL: boolean;
  clientToProxyRequest: http.IncomingMessage | http2.Http2ServerRequest;
  proxyToClientResponse?: http.ServerResponse | http2.Http2ServerResponse;
}

import { ClientRequest } from 'http';
import { constants } from 'http2';
import IMitmRequestContext from '../interfaces/IMitmRequestContext';

// A failed HTTP/1 request owns its whole lease even before ClientRequest exists.
// HTTP/2 streams share the connection, so cancel only this stream.
export default function abortUpstream(context: IMitmRequestContext): void {
  const request = context.proxyToServerRequest;
  const socket = context.proxyToServerMitmSocket;
  context.proxyToServerRequest = undefined;
  context.proxyToServerMitmSocket = undefined;
  try {
    if (request instanceof ClientRequest) request.destroy();
    else if (request && !request.closed) request.close(constants.NGHTTP2_CANCEL);
  } catch {
    // A concurrently closed stream may already have lost its session.
  } finally {
    if (!context.isServerHttp2) socket?.close();
  }
}

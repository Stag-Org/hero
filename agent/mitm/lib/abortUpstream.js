"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = abortUpstream;
const http_1 = require("http");
const http2_1 = require("http2");
// A failed HTTP/1 request owns its whole lease even before ClientRequest exists.
// HTTP/2 streams share the connection, so cancel only this stream.
function abortUpstream(context) {
    const request = context.proxyToServerRequest;
    const socket = context.proxyToServerMitmSocket;
    context.proxyToServerRequest = undefined;
    context.proxyToServerMitmSocket = undefined;
    try {
        if (request instanceof http_1.ClientRequest)
            request.destroy();
        else if (request && !request.closed)
            request.close(http2_1.constants.NGHTTP2_CANCEL);
    }
    catch {
        // A concurrently closed stream may already have lost its session.
    }
    finally {
        if (!context.isServerHttp2)
            socket?.close();
    }
}
//# sourceMappingURL=abortUpstream.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = createWebsocketHandler;
const http = require("http");
const WebSocket = require("ws");
const ResourceType_1 = require("../interfaces/ResourceType");
const extractRequestDetails_1 = require("./extractRequestDetails");
const RequestContext_1 = require("./RequestContext");
function createWebsocketHandler(server, detectionContext) {
    // the plugins' messages are short: at most 1 MB (ws's default is 100 MB)
    const wss = new WebSocket.Server({
        clientTracking: false,
        noServer: true,
        maxPayload: 1024 * 1024,
    });
    return async function websocketHandler(req, socket, head) {
        socket.on('error', error => console.log('WS socket error', error.message));
        try {
            await handleUpgrade(req, socket, head);
        }
        catch (err) {
            console.log('WS upgrade error %s', String(req.url).replace(/\n|\r/g, ''), err);
            rejectUpgrade(socket, 500);
        }
    };
    async function handleUpgrade(req, socket, head) {
        const { sessionTracker } = detectionContext;
        let sessionId;
        try {
            sessionId = server.getRequestUrl(req).searchParams.get('sessionId');
        }
        catch {
            return rejectUpgrade(socket, 400);
        }
        const session = sessionId ? sessionTracker.getSession(sessionId) : undefined;
        if (!session)
            return rejectUpgrade(socket, 404);
        sessionTracker.touchSession(session.id);
        const { requestDetails, requestUrl } = await (0, extractRequestDetails_1.default)(server, req, session, ResourceType_1.default.WebsocketUpgrade);
        const ctx = new RequestContext_1.default(server, req, null, requestUrl, requestDetails, session);
        const userAgentId = ctx.session.userAgentId;
        session.recordRequest(requestDetails);
        console.log('%s %s: from %s (%s)', 'WS', requestDetails.url, requestDetails.remoteAddress, userAgentId);
        const handlerFn = server.getHandlerFn(requestUrl.pathname);
        wss.handleUpgrade(req, socket, head, ws => {
            ws.on('error', error => console.log('WS error', error.message));
            ws.on('message', async (message) => {
                console.log(`WS: Received message ${message} on ${req.headers.host}`);
                ws.send('back at you');
            });
            if (handlerFn) {
                Promise.resolve()
                    .then(() => handlerFn(ctx))
                    .catch(error => {
                    console.log('WS handler error %s', requestUrl.pathname, error);
                    ws.terminate();
                });
            }
        });
    }
}
// Answers an upgrade request that won't become a WebSocket, and closes its connection.
function rejectUpgrade(socket, status) {
    if (socket.writable) {
        socket.end(`HTTP/1.1 ${status} ${http.STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    }
    else {
        socket.destroy();
    }
}
//# sourceMappingURL=createWebsocketHandler.js.map
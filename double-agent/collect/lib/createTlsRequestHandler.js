"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = createTlsRequestHandler;
const http_1 = require("http");
const index_1 = require("@double-agent/config/index");
const extractRequestDetails_1 = require("./extractRequestDetails");
const RequestContext_1 = require("./RequestContext");
const DomainUtils_1 = require("./DomainUtils");
const { TlsDomain } = index_1.default.collect.domains;
function createTlsRequestHandler(server, serverContext) {
    return async function requestHandler(req, res) {
        try {
            await handleRequest(server, serverContext, req, res);
        }
        catch (err) {
            console.log('TLS request error %s', String(req.url).replace(/\n|\r/g, ''), err);
            sendError(res, 500);
        }
    };
}
async function handleRequest(server, serverContext, req, res) {
    const { sessionTracker } = serverContext;
    if (!(0, DomainUtils_1.isRecognizedDomain)(req.headers.host ?? '', [TlsDomain])) {
        console.warn('Invalid domain used to access site', String(req.url).replace(/\n|\r/g, ''), String(req.headers.host).replace(/\n|\r/g, ''));
        // the request is a copy sent by the tls-server child, which closes the connection once answered
        return sendError(res, 421);
    }
    let requestUrl;
    try {
        requestUrl = server.getRequestUrl(req);
    }
    catch {
        return sendError(res, 400);
    }
    const sessionId = requestUrl.searchParams.get('sessionId');
    const session = sessionId ? sessionTracker.getSession(sessionId) : undefined;
    if (!session)
        return sendError(res, 404);
    sessionTracker.touchSession(session.id);
    const { requestDetails } = await (0, extractRequestDetails_1.default)(server, req, session);
    const ctx = new RequestContext_1.default(server, req, res, requestUrl, requestDetails, session);
    const handler = server.getHandlerFn(requestUrl.pathname);
    session.recordRequest(requestDetails);
    if (handler) {
        await handler(ctx);
    }
    else {
        res.writeHead(404).end(JSON.stringify({ message: 'Not found' }));
    }
}
function sendError(res, status) {
    if (res.finished)
        return;
    res
        .writeHead(status, { 'content-type': 'application/json' })
        .end(JSON.stringify({ message: http_1.STATUS_CODES[status] }));
}
//# sourceMappingURL=createTlsRequestHandler.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = createHttpRequestHandler;
const http_1 = require("http");
const http2 = require("http2");
const fs = require("fs");
const index_1 = require("@double-agent/config/index");
const extractRequestDetails_1 = require("./extractRequestDetails");
const RequestContext_1 = require("./RequestContext");
const DomainUtils_1 = require("./DomainUtils");
const { CrossDomain, MainDomain, SubDomain } = index_1.default.collect.domains;
function createHttpRequestHandler(server, serverContext) {
    return async function requestHandler(req, res) {
        try {
            await handleRequest(server, serverContext, req, res);
        }
        catch (err) {
            console.log('Request error %s %s', req.method, String(req.url).replace(/\n|\r/g, ''), err);
            sendError(res, err?.status === 413 ? 413 : 500);
        }
    };
}
async function handleRequest(server, serverContext, req, res) {
    if (req.method === 'HEAD') {
        // BrowserStack sends head requests to check if a domain is active. not part of the tests..
        console.log('HEAD request inbound. Should not be getting this.', String(req.url).replace(/\n|\r/g, ''), String(req.headers).replace(/\n|\r/g, ''));
        res.end();
        return;
    }
    const { sessionTracker } = serverContext;
    let requestUrl;
    try {
        requestUrl = server.getRequestUrl(req);
    }
    catch {
        // a Host or path that doesn't make a URL
        return sendError(res, 400);
    }
    const route = server.getRoute(requestUrl.pathname);
    if (!(0, DomainUtils_1.isRecognizedDomain)(requestUrl.host, [MainDomain, SubDomain, CrossDomain])) {
        // an HTTP/2 request shares its connection, and its socket can't be destroyed: close just its stream
        if (req instanceof http2.Http2ServerRequest)
            req.stream.close(http2.constants.NGHTTP2_REFUSED_STREAM);
        else
            req.socket.destroy();
        console.warn('Invalid domain used to access site', String(req.url).replace(/\n|\r/g, ''), String(req.headers.host).replace(/\n|\r/g, ''));
        return;
    }
    if (requestUrl.pathname === '/favicon.ico') {
        return sendFavicon(res);
    }
    if (route?.isAsset) {
        await route?.handlerFn({ res });
        return;
    }
    const sessionId = requestUrl.searchParams.get('sessionId');
    const session = sessionId ? sessionTracker.getSession(sessionId) : undefined;
    if (!session) {
        console.log('Missing session %s', String(req.url).replace(/\n|\r/g, ''));
        return sendError(res, 404);
    }
    sessionTracker.touchSession(sessionId);
    const { requestDetails } = await (0, extractRequestDetails_1.default)(server, req, session);
    const ctx = new RequestContext_1.default(server, req, res, requestUrl, requestDetails, session);
    const userAgentId = session.userAgentId;
    session.recordRequest(requestDetails);
    console.log(userAgentId, req.headers['user-agent']);
    console.log('%s %s: from %s (%s)', requestDetails.method, requestDetails.url, requestDetails.remoteAddress, userAgentId);
    if (req.method === 'OPTIONS') {
        sendPreflight(ctx);
        if (route?.preflightHandlerFn)
            await route?.preflightHandlerFn(ctx);
    }
    else if (route?.handlerFn) {
        await route?.handlerFn(ctx);
    }
    else {
        res.writeHead(404).end(JSON.stringify({ message: 'Not found' }));
    }
}
// Answers with the status alone. An error's message can hold characters a status line can't.
function sendError(res, status) {
    try {
        if (res.headersSent) {
            // part of the answer went out already
            res.end();
            return;
        }
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ message: http_1.STATUS_CODES[status] }));
    }
    catch (error) {
        console.log('Could not answer with %s', status, error);
        if ('stream' in res)
            res.stream.destroy();
        else
            res.destroy();
    }
}
function sendPreflight(ctx) {
    // A sandboxed iframe has an opaque origin, sent as "null". Chrome only accepts the
    // preflight when the answer echoes that exact value.
    ctx.res.writeHead(204, {
        'Access-Control-Allow-Origin': ctx.req.headers.origin,
        'Access-Control-Allow-Methods': 'GET,POST',
        'Access-Control-Allow-Headers': ctx.req.headers['access-control-request-headers'] ?? '',
        'Content-Length': 0,
        Vary: 'Origin',
    });
    ctx.res.end('');
}
let favicon;
function sendFavicon(res) {
    favicon ??= fs.readFileSync(`${__dirname}/../public/favicon.ico`);
    res.writeHead(200, { 'Content-Type': 'image/x-icon' });
    res.end(favicon);
}
//# sourceMappingURL=createHttpRequestHandler.js.map
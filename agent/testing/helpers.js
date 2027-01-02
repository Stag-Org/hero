"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isLocalProxyRequest = exports.needsClosing = void 0;
exports.runKoaServer = runKoaServer;
exports.sslCerts = sslCerts;
exports.runHttpsServer = runHttpsServer;
exports.runHttpServer = runHttpServer;
exports.httpRequest = httpRequest;
exports.getProxyAgent = getProxyAgent;
exports.httpGet = httpGet;
exports.http2Get = http2Get;
exports.readHttp2Response = readHttp2Response;
exports.runHttp2Server = runHttp2Server;
exports.httpGetWithSocket = httpGetWithSocket;
exports.getTlsConnection = getTlsConnection;
exports.getLogo = getLogo;
exports.readableToBuffer = readableToBuffer;
exports.beforeEach = beforeEach;
exports.afterEach = afterEach;
exports.afterAll = afterAll;
exports.onClose = onClose;
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const utils_1 = require("@stag-org/commons/lib/utils");
const unblocked_agent_mitm_socket_1 = __importDefault(require("@stag-org/unblocked-agent-mitm-socket"));
const MitmSocketSession_1 = __importDefault(require("@stag-org/unblocked-agent-mitm-socket/lib/MitmSocketSession"));
const env_1 = __importDefault(require("@stag-org/unblocked-agent-mitm/env"));
const Fs = __importStar(require("fs"));
const http = __importStar(require("http"));
const http_proxy_agent_1 = require("http-proxy-agent");
const http2 = __importStar(require("http2"));
const https = __importStar(require("https"));
const https_proxy_agent_1 = require("https-proxy-agent");
const Path = __importStar(require("path"));
const querystring = __importStar(require("querystring"));
const Url = __importStar(require("url"));
const url_1 = require("url");
const KoaMulter = require("@koa/multer");
const KoaRouter = require("@koa/router");
const Koa = require("koa");
const index_1 = require("./index");
const { log } = (0, Logger_1.default)(module);
// Keep fixture servers referenced until cleanup so Vitest can detect a missing close.
exports.needsClosing = [];
async function runKoaServer(onlyCloseOnFinal = true) {
    const koa = new Koa();
    const router = new KoaRouter();
    const exampleOrgPath = Path.join(__dirname, 'html', 'example.org.html');
    const exampleOrgHtml = Fs.readFileSync(exampleOrgPath, 'utf-8');
    const upload = KoaMulter(); // note you can pass `multer` options here
    koa.use(router.routes()).use(router.allowedMethods());
    koa.on('error', error => log.warn('Koa error', { error }));
    const server = await new Promise(resolve => {
        const koaServer = koa.listen(() => {
            resolve(koaServer);
        });
    });
    const destroyer = destroyServerFn(server);
    const port = server.address().port;
    router.baseHost = `localhost:${port}`;
    router.baseUrl = `http://${router.baseHost}`;
    router.get('/', ctx => {
        ctx.body = exampleOrgHtml;
    });
    router.close = () => {
        if (router.isClosing) {
            return;
        }
        router.isClosing = true;
        return destroyer();
    };
    router.onlyCloseOnFinal = onlyCloseOnFinal;
    exports.needsClosing.push(router);
    router.koa = koa;
    router.server = server;
    router.upload = upload;
    return router;
}
function sslCerts() {
    return {
        key: Fs.readFileSync(`${__dirname}/certs/key.pem`),
        cert: Fs.readFileSync(`${__dirname}/certs/cert.pem`),
    };
}
async function runHttpsServer(handler, onlyCloseOnFinal = false) {
    const options = {
        ...sslCerts(),
    };
    const server = https.createServer(options, handler).listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    const destroyServer = destroyServerFn(server);
    bindSslListeners(server);
    const port = server.address().port;
    const baseUrl = `https://localhost:${port}`;
    const httpServer = {
        isClosing: false,
        on(eventName, fn) {
            server.on(eventName, fn);
        },
        close() {
            if (httpServer.isClosing) {
                return Promise.resolve();
            }
            httpServer.isClosing = true;
            return destroyServer();
        },
        onlyCloseOnFinal,
        baseUrl,
        url: `${baseUrl}/`,
        port,
        server,
    };
    exports.needsClosing.push(httpServer);
    return httpServer;
}
async function runHttpServer(params = {}) {
    const { onRequest, onPost, addToResponse, handler } = params;
    const server = http.createServer();
    const destroyServer = destroyServerFn(server);
    server.on('request', async (request, response) => {
        if (handler)
            return handler(request, response);
        if (onRequest)
            onRequest(request.url ?? '/', request.method ?? 'GET', request.headers);
        if (addToResponse)
            addToResponse(response);
        let pageBody = 'Hello';
        const requestUrl = Url.parse(request.url ?? '/');
        if (requestUrl.pathname === '/') {
            return response.end(`<html><head></head><body>Hello world</body></html>`);
        }
        if (requestUrl.pathname === '/page1') {
            if (request.method === 'OPTIONS') {
                response.writeHead(200, {
                    'Access-Control-Allow-Origin': '*',
                    'Access-Control-Allow-Methods': 'GET',
                    'Access-Control-Allow-Headers': 'X-Custom-Header',
                });
                return response.end('');
            }
            return response.end(`<html><head></head><body>
<form action="/page2" method="post"><input type="text" id="input" name="thisText"/><input type="submit" id="submit-button" name="submit"/></form>
</body></html>`);
        }
        if (requestUrl.pathname === '/page2' && request.method === 'POST') {
            let body = '';
            for await (const chunk of request) {
                body += chunk;
            }
            // biome-ignore lint/suspicious/noShadow: the inner name is the one meant here
            const params = querystring.parse(body);
            pageBody = params.thisText;
            if (onPost)
                onPost(params.thisText);
        }
        response.end(`<html><head></head><body>${pageBody}</body></html>`);
    });
    server.listen();
    await new Promise(resolve => server.once('listening', resolve));
    const port = server.address().port;
    const baseUrl = `http://localhost:${port}`;
    const httpServer = {
        isClosing: false,
        onlyCloseOnFinal: params.onlyCloseOnFinal ?? false,
        on(eventName, fn) {
            server.on(eventName, fn);
        },
        close() {
            if (httpServer.isClosing) {
                return Promise.resolve();
            }
            httpServer.isClosing = true;
            return destroyServer();
        },
        baseUrl,
        url: `${baseUrl}/`,
        port,
        server,
    };
    exports.needsClosing.push(httpServer);
    return httpServer;
}
function httpRequest(urlStr, method, proxyHost, proxyAuth, headers = {}, response, postData) {
    const createdPromise = (0, utils_1.createPromise)();
    const { promise, resolve, reject } = createdPromise;
    const url = new url_1.URL(urlStr);
    const urlPort = extractPort(url);
    const urlPath = [url.pathname, url.search].join('');
    const options = {
        host: url.hostname,
        port: urlPort,
        method,
        path: urlPath,
        headers: headers || {},
        rejectUnauthorized: false,
    };
    if (proxyHost) {
        options.agent = getProxyAgent(url, proxyHost, proxyAuth);
    }
    const client = url.protocol === 'https:' ? https : http;
    const req = client.request(options, (res) => {
        if (createdPromise.isResolved)
            return;
        if (response)
            response(res);
        resolve(readResponseBody(res));
    });
    req.on('error', reject);
    if (postData)
        req.write(postData);
    req.end();
    return promise;
}
function getProxyAgent(url, proxyHost, auth) {
    const proxyUrl = new url_1.URL(proxyHost);
    if (auth) {
        proxyUrl.username = auth.split(':')[0];
        proxyUrl.password = auth.split(':')[1];
    }
    return url.protocol === 'https:' ? new https_proxy_agent_1.HttpsProxyAgent(proxyUrl) : new http_proxy_agent_1.HttpProxyAgent(proxyUrl);
}
function httpGet(urlStr, proxyHost, proxyAuth, headers = {}) {
    return httpRequest(urlStr, 'GET', proxyHost, proxyAuth, headers);
}
async function http2Get(host, headers, 
// biome-ignore lint/suspicious/noShadow: the outer name is declared after this one
sessionId, proxyUrl) {
    const hostUrl = new url_1.URL(host);
    const socketSession = new MitmSocketSession_1.default(index_1.TestLogger.forTest(module.parent ?? module), {
        clientHelloId: 'Chrome79',
        rejectUnauthorized: false,
    });
    index_1.Helpers.needsClosing.push(socketSession);
    const tlsConnection = getTlsConnection(Number(hostUrl.port || 443), hostUrl.hostname, false, proxyUrl);
    index_1.Helpers.onClose(() => tlsConnection.close());
    await tlsConnection.connect(socketSession);
    const tlsSocket = tlsConnection.socket;
    if (!tlsSocket)
        throw new Error(`The TLS connection to ${host} has no socket.`);
    const client = http2.connect(host, {
        createConnection: () => tlsSocket,
    });
    index_1.Helpers.onClose(() => client.close());
    return await readHttp2Response(client, headers);
}
async function readHttp2Response(client, headers) {
    const responseStream = client.request(headers);
    const ready = (0, utils_1.createPromise)(10e3, 'Timeout waiting for HTTP/2 response headers');
    const onHeaders = () => ready.resolve();
    const onInterrupted = () => ready.reject(new Error('HTTP/2 stream closed before response headers'));
    responseStream.once('response', onHeaders);
    responseStream.once('aborted', onInterrupted);
    responseStream.once('close', onInterrupted);
    responseStream.once('error', ready.reject);
    client.once('error', ready.reject);
    try {
        await ready.promise;
    }
    catch (error) {
        responseStream.destroy();
        throw error;
    }
    finally {
        responseStream.off('response', onHeaders);
        responseStream.off('aborted', onInterrupted);
        responseStream.off('close', onInterrupted);
        responseStream.off('error', ready.reject);
        client.off('error', ready.reject);
    }
    return (await readableToBuffer(responseStream)).toString();
}
async function runHttp2Server(handler) {
    const h2ServerStarted = (0, utils_1.createPromise)();
    const sessions = new Set();
    const server = http2.createSecureServer(sslCerts(), handler).listen(0, () => {
        h2ServerStarted.resolve();
    });
    bindSslListeners(server);
    const closeServer = destroyServerFn(server);
    server.on('session', session => {
        sessions.add(session);
        session.once('close', () => sessions.delete(session));
    });
    await h2ServerStarted.promise;
    const port = server.address().port;
    const baseUrl = `https://localhost:${port}`;
    const httpServer = {
        isClosing: false,
        onlyCloseOnFinal: false,
        on(eventName, fn) {
            server.on(eventName, fn);
        },
        close() {
            if (httpServer.isClosing) {
                return Promise.resolve();
            }
            httpServer.isClosing = true;
            for (const session of sessions) {
                session.socket?.unref();
                session.destroy();
            }
            // Destroy raw connections too, including peers still negotiating TLS.
            return closeServer();
        },
        baseUrl,
        url: `${baseUrl}/`,
        port,
        server,
    };
    exports.needsClosing.push(httpServer);
    return httpServer;
}
function httpGetWithSocket(url, clientOptions, socket) {
    const onSocketClose = () => rejectSocket(new Error('Socket closed before response'));
    let rejectSocket;
    const result = new Promise((resolve, reject) => {
        rejectSocket = reject;
        socket.once('close', onSocketClose);
        socket.once('error', reject);
        const request = https.get(url, {
            ...clientOptions,
            // no agent: Node uses createConnection directly (undefined acts like null here)
            agent: undefined,
            createConnection: () => socket,
        }, res => resolve(readResponseBody(res)));
        request.on('error', reject);
    });
    return result.finally(() => {
        socket.off('close', onSocketClose);
        socket.off('error', rejectSocket);
    });
}
async function readResponseBody(res) {
    // The async iterator rejects on a premature close. Decode only once, after the last byte.
    const body = await readableToBuffer(res);
    return body.toString('utf8');
}
let sessionId = 0;
function getTlsConnection(serverPort, host = 'localhost', isWebsocket = false, proxyUrl) {
    const tlsConnection = new unblocked_agent_mitm_socket_1.default(`session${(sessionId += 1)}`, index_1.TestLogger.forTest(module.parent ?? module), {
        host,
        port: String(serverPort),
        servername: host,
        isWebsocket,
        isSsl: true,
        proxyUrl,
    });
    index_1.Helpers.onClose(() => tlsConnection.close());
    return tlsConnection;
}
function getLogo() {
    return Fs.readFileSync(`${__dirname}/html/img.png`);
}
async function readableToBuffer(res) {
    const buffer = [];
    for await (const data of res) {
        buffer.push(data);
    }
    return Buffer.concat(buffer);
}
async function beforeEach() {
    index_1.TestLogger.testNumber += 1;
}
function afterEach() {
    return closeAll(false);
}
async function afterAll() {
    await closeAll(true);
}
async function closeAll(isFinal = false) {
    const closeList = [...exports.needsClosing];
    exports.needsClosing.length = 0;
    await Promise.all(closeList.map(async (toClose, i) => {
        if (!toClose.close) {
            console.log('Error closing', { closeIndex: i });
            return;
        }
        if (toClose.onlyCloseOnFinal && !isFinal) {
            exports.needsClosing.push(toClose);
            return;
        }
        try {
            await toClose.close();
        }
        catch (err) {
            if (err instanceof IPendingWaitEvent_1.CanceledPromiseError)
                return;
            console.log('Error shutting down', err);
        }
    }));
}
function bindSslListeners(server) {
    if (env_1.default.sslKeylogFile) {
        const logFile = Fs.createWriteStream(env_1.default.sslKeylogFile, { flags: 'a' });
        server.on('keylog', line => logFile.write(line));
    }
}
function onClose(closeFn, onlyCloseOnFinal = false) {
    exports.needsClosing.push({ close: closeFn, onlyCloseOnFinal });
}
function extractPort(url) {
    if (url.port)
        return url.port;
    if (url.protocol === 'https:')
        return 443;
    return 80;
}
function destroyServerFn(server) {
    const connections = new Set();
    server.on('connection', (conn) => {
        connections.add(conn);
        conn.on('close', () => connections.delete(conn));
    });
    return () => new Promise(resolve => {
        for (const conn of connections) {
            conn.destroy();
        }
        server.close(() => {
            setTimeout(resolve, 10);
        });
    });
}
var proxyRequests_1 = require("./proxyRequests");
Object.defineProperty(exports, "isLocalProxyRequest", { enumerable: true, get: function () { return proxyRequests_1.isLocalProxyRequest; } });
//# sourceMappingURL=helpers.js.map
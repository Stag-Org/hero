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
exports.runHttp2Server = runHttp2Server;
exports.waitForElement = waitForElement;
exports.getLogo = getLogo;
exports.readableToBuffer = readableToBuffer;
exports.afterEach = afterEach;
exports.afterAll = afterAll;
exports.onClose = onClose;
exports.createSession = createSession;
const Fs = __importStar(require("fs"));
const Path = __importStar(require("path"));
const Url = __importStar(require("url"));
const querystring = __importStar(require("querystring"));
const http = __importStar(require("http"));
const https = __importStar(require("https"));
const utils_1 = require("@stag-org/commons/lib/utils");
const koa_1 = __importDefault(require("koa"));
const router_1 = __importDefault(require("@koa/router"));
const multer_1 = __importDefault(require("@koa/multer"));
const http2 = __importStar(require("http2"));
const hero_core_1 = __importStar(require("@stag-org/hero-core"));
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const IJsPathFunctions_1 = require("@stag-org/unblocked-specification/agent/browser/IJsPathFunctions");
const index_1 = require("./index");
const { log } = (0, Logger_1.default)(module);
// Keep fixture servers referenced until cleanup so Vitest can detect a missing close.
exports.needsClosing = [];
async function runKoaServer(onlyCloseOnFinal = true) {
    const koa = new koa_1.default();
    const router = new router_1.default();
    const exampleOrgPath = Path.join(__dirname, 'html', 'example.org.html');
    const exampleOrgHtml = Fs.readFileSync(exampleOrgPath, 'utf-8');
    const upload = (0, multer_1.default)(); // note you can pass `multer` options here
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
    const { onRequest, onPost, addToResponse } = params;
    const server = http.createServer();
    const destroyServer = destroyServerFn(server);
    server.on('request', async (request, response) => {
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
async function runHttp2Server(handler) {
    const h2ServerStarted = (0, utils_1.createPromise)();
    const sessions = new Set();
    const server = http2.createSecureServer(sslCerts(), handler).listen(0, () => {
        h2ServerStarted.resolve();
    });
    bindSslListeners(server);
    server.on('session', session => {
        sessions.add(session);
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
            return new Promise(resolve => {
                server.close(() => setTimeout(resolve, 10));
            });
        },
        baseUrl,
        url: `${baseUrl}/`,
        port,
        server,
    };
    exports.needsClosing.push(httpServer);
    return httpServer;
}
let domListenerId = 1;
async function waitForElement(jsPath, frame) {
    if (frame.tab.isClosing)
        throw new Error('Tab closed before waiting for element');
    const listener = frame.tab.addDomStateListener(`${(domListenerId += 1)}`, {
        url: undefined,
        name: undefined,
        callsite: `callsite:${domListenerId}`,
        commands: {
            visibility: [
                frame.id,
                'FrameEnvironment.execJsPath',
                [[...jsPath, [IJsPathFunctions_1.getComputedVisibilityFnName]]],
            ],
        },
    });
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
            listener.stop({
                didMatch: false,
                error: new Error('Timeout waiting for element: ' + JSON.stringify(jsPath)),
            });
        }, 30e3);
        const onUpdated = ({ visibility }) => {
            if (visibility?.value?.nodeExists)
                listener.stop({ didMatch: true });
        };
        // stop also runs when the tab closes, before the timeout or a match.
        listener.once('resolved', ({ didMatch, error }) => {
            clearTimeout(timeout);
            listener.off('updated', onUpdated);
            if (didMatch)
                resolve();
            else
                reject(error ?? new Error('Element wait stopped before a match'));
        });
        listener.on('updated', onUpdated);
    });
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
function afterEach() {
    return closeAll(false);
}
async function afterAll() {
    try {
        await closeAll(true);
    }
    finally {
        await hero_core_1.default.shutdown();
    }
}
async function closeAll(isFinal = false) {
    const closeList = exports.needsClosing.splice(0);
    const errors = [];
    await Promise.all(closeList.map(async (toClose) => {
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
            if (!isFinal)
                exports.needsClosing.push({ close: () => toClose.close(), onlyCloseOnFinal: true });
            errors.push(err);
        }
    }));
    if (errors.length === 1)
        throw errors[0];
    if (errors.length)
        throw new AggregateError(errors, 'Multiple fixtures failed to close');
}
function bindSslListeners(server) {
    if (process.env.SSLKEYLOGFILE) {
        const logFile = Fs.createWriteStream(process.env.SSLKEYLOGFILE, { flags: 'a' });
        server.on('keylog', line => logFile.write(line));
    }
}
// shared with the agent's test helpers, which the browser emulator's tests use
// a module of its own: the agent's test helpers load Chrome's package
var proxyRequests_1 = require("@stag-org/unblocked-agent-testing/proxyRequests");
Object.defineProperty(exports, "isLocalProxyRequest", { enumerable: true, get: function () { return proxyRequests_1.isLocalProxyRequest; } });
function onClose(closeFn, onlyCloseOnFinal = false) {
    exports.needsClosing.push({ close: closeFn, onlyCloseOnFinal });
}
let core;
async function createSession(options) {
    core ??= await hero_core_1.default.start();
    const connection = core.addConnection();
    index_1.Helpers.onClose(() => connection.disconnect());
    const meta = await connection.createSession(options);
    const tab = hero_core_1.Session.getTab(meta);
    if (!tab)
        throw new Error(`Tab ${meta.tabId} was not found after creating the session.`);
    index_1.Helpers.needsClosing.push(tab.session);
    return { tab, session: tab.session };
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
//# sourceMappingURL=helpers.js.map
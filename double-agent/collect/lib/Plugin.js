"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Path = require("path");
const url_1 = require("url");
const events_1 = require("events");
const IAssignment_1 = require("@double-agent/collect-controller/interfaces/IAssignment");
const config_1 = require("@double-agent/config");
const TlsServer_1 = require("../servers/TlsServer");
const HttpServer_1 = require("../servers/HttpServer");
const HttpsServer_1 = require("../servers/HttpsServer");
const DomainUtils_1 = require("./DomainUtils");
const Document_1 = require("./Document");
const Http2Server_1 = require("../servers/Http2Server");
var Protocol;
(function (Protocol) {
    Protocol["all"] = "all";
    Protocol["allHttp1"] = "allHttp1";
    Protocol["http"] = "http";
    Protocol["https"] = "https";
    Protocol["http2"] = "http2";
    Protocol["ws"] = "ws";
    Protocol["wss"] = "wss";
    Protocol["tls"] = "tls";
})(Protocol || (Protocol = {}));
// The ports plugin servers listen on. Each is handed out once until it is released, also after the counter wraps.
const portsInUse = new Set();
const releasedPorts = [];
let portCounter = config_1.default.collect.pluginStartingPort;
class Plugin extends events_1.EventEmitter {
    constructor(pluginDir) {
        super();
        this.outputFiles = 1;
        this.pagesByAssignmentType = {
            [IAssignment_1.AssignmentType.Individual]: [],
            [IAssignment_1.AssignmentType.OverTime]: [],
        };
        this.routes = {};
        this.tlsServerBySessionId = {};
        this.dir = pluginDir;
        this.id = Path.basename(pluginDir);
        // eslint-disable-next-line global-require,import/no-dynamic-require
        const packageJson = require(`${pluginDir}/package.json`);
        if (packageJson) {
            this.summary = packageJson.description;
        }
        this.initialize();
    }
    pagesForSession(session) {
        return this.pagesByAssignmentType[session.assignmentType].map((page, pageIndex) => {
            return this.convertToSessionPage(page, session.id, pageIndex);
        });
    }
    convertToSessionPage(page, sessionId, pageIndex) {
        const { protocol, path } = page.route;
        const { MainDomain, TlsDomain } = config_1.default.collect.domains;
        const domain = page.domain || (protocol === Protocol.tls ? TlsDomain : MainDomain);
        const server = this.getServer(protocol, sessionId);
        let urlProtocol = protocol;
        if (protocol === Protocol.tls || protocol === Protocol.http2) {
            urlProtocol = Protocol.https;
        }
        const baseUrl = `${urlProtocol}://${domain}:${server.port}`;
        const fullPath = `/${this.id}${path.startsWith('/') ? path : `/${path}`}`;
        let url = new url_1.URL(fullPath, baseUrl).href;
        url = (0, DomainUtils_1.addPageIndexToUrl)(url, pageIndex);
        url = (0, DomainUtils_1.addSessionIdToUrl)(url, sessionId);
        const sessionPage = { url };
        if (page.waitForReady || page.clickNext) {
            sessionPage.waitForElementSelector = Document_1.default.waitForElementSelector;
        }
        if (page.isRedirect) {
            sessionPage.isRedirect = page.isRedirect;
        }
        if (page.clickNext) {
            sessionPage.clickElementSelector = Document_1.default.clickElementSelector;
        }
        if (page.navigatesItself) {
            sessionPage.navigatesItself = true;
        }
        return sessionPage;
    }
    async createServersForSession(session) {
        if (!this.pagesByAssignmentType[session.assignmentType].length)
            return;
        const { sessionTracker, pluginDelegate } = session;
        const serverContext = { sessionTracker, pluginDelegate, plugin: this };
        for (const [protocol, routesByPath] of Object.entries(this.routes)) {
            if (protocol === Protocol.ws) {
                await this.createServer(Protocol.http, serverContext, session.id, routesByPath);
                await this.createServer(Protocol.https, serverContext, session.id, routesByPath);
                await this.createServer(Protocol.http2, serverContext, session.id, routesByPath);
            }
            await this.createServer(protocol, serverContext, session.id, routesByPath);
        }
    }
    onServerStart(protocol, callback) {
        this.once(`${protocol}-started`, callback);
    }
    onServerStop(protocol, callback) {
        this.once(`${protocol}-stopped`, callback);
    }
    async stop() {
        await Promise.all([
            this.http2Server?.stop(),
            this.httpServer?.stop(),
            this.httpsServer?.stop(),
        ]);
        for (const server of [this.http2Server, this.httpServer, this.httpsServer]) {
            if (server)
                releasePort(server.port);
        }
        for (const tls of Object.values(this.tlsServerBySessionId)) {
            await tls.stop();
            releasePort(tls.port);
        }
    }
    async closeServersForSession(sessionId) {
        if (!this.tlsServerBySessionId[sessionId])
            return;
        await this.tlsServerBySessionId[sessionId].stop();
        releasePort(this.tlsServerBySessionId[sessionId].port);
        delete this.tlsServerBySessionId[sessionId];
    }
    getServer(protocol, sessionId, currentProtocol) {
        if (protocol === Protocol.ws || protocol === Protocol.wss) {
            protocol = currentProtocol;
        }
        if (protocol === Protocol.tls) {
            return this.tlsServerBySessionId[sessionId];
        }
        if (protocol === Protocol.http) {
            return this.httpServer;
        }
        if (protocol === Protocol.https) {
            return this.httpsServer;
        }
        if (protocol === Protocol.http2) {
            return this.http2Server;
        }
    }
    registerRoute(protocol, path, handlerFn, preflightHandlerFn) {
        if (protocol === Protocol.all || protocol === Protocol.ws || protocol === Protocol.allHttp1) {
            this.registerRoute(Protocol.http, path, handlerFn, preflightHandlerFn);
            this.registerRoute(Protocol.https, path, handlerFn, preflightHandlerFn);
            if (protocol === Protocol.all) {
                this.registerRoute(Protocol.http2, path, handlerFn, preflightHandlerFn);
            }
            return;
        }
        this.routes[protocol] = this.routes[protocol] || {};
        if (this.routes[protocol][path]) {
            throw new Error(`Path already exists: ${protocol}:${path}`);
        }
        const route = {
            protocol,
            path,
            handlerFn: handlerFn.bind(this),
        };
        if (preflightHandlerFn) {
            route.preflightHandlerFn = preflightHandlerFn.bind(this);
        }
        this.routes[protocol][path] = route;
    }
    registerAsset(protocol, path, handler) {
        if (protocol === Protocol.all || protocol === Protocol.allHttp1) {
            this.registerAsset(Protocol.http, path, handler);
            this.registerAsset(Protocol.https, path, handler);
            if (protocol === Protocol.all) {
                this.registerAsset(Protocol.http2, path, handler);
            }
            return;
        }
        this.routes[protocol] = this.routes[protocol] || {};
        if (this.routes[protocol][path]) {
            throw new Error(`Path already exists: ${protocol}:${path}`);
        }
        this.routes[protocol][path] = {
            protocol,
            path,
            handlerFn: handler.bind(this),
            isAsset: true,
        };
    }
    registerPages(...pages) {
        this.pagesByAssignmentType[IAssignment_1.AssignmentType.Individual] = pages;
    }
    registerPagesOverTime(...pages) {
        this.pagesByAssignmentType[IAssignment_1.AssignmentType.OverTime] = pages;
    }
    async createServer(protocol, serverContext, sessionId, routesByPath) {
        // one HTTP, HTTPS and HTTP/2 server for the plugin, and a TLS server for each session
        if (protocol === Protocol.tls) {
            const server = await startOnFreePort(port => new TlsServer_1.default(port, routesByPath).start(serverContext));
            this.tlsServerBySessionId[sessionId] = server;
            console.log(`${this.id} listening on ${server.port} (TLS)`);
        }
        else if (protocol === Protocol.http) {
            if (this.httpServer)
                return;
            this.httpServer = await startOnFreePort(port => new HttpServer_1.default(port, routesByPath).start(serverContext));
            console.log(`${this.id} listening on ${this.httpServer.port} (HTTP)`);
        }
        else if (protocol === Protocol.https) {
            if (this.httpsServer)
                return;
            this.httpsServer = await startOnFreePort(port => new HttpsServer_1.default(port, routesByPath).start(serverContext));
            console.log(`${this.id} listening on ${this.httpsServer.port} (HTTPS)`);
        }
        else if (protocol === Protocol.http2) {
            if (this.http2Server)
                return;
            this.http2Server = await startOnFreePort(port => new Http2Server_1.default(port, routesByPath).start(serverContext));
            console.log(`${this.id} listening on ${this.http2Server.port} (HTTP2)`);
        }
        this.emit(`${protocol}-started`);
    }
}
exports.default = Plugin;
// Starts a server on the next free plugin port. A port another program listens on is skipped, and not tried again.
async function startOnFreePort(start) {
    for (let attempt = 1;; attempt += 1) {
        const port = takePort();
        try {
            return await start(port);
        }
        catch (error) {
            if (error?.code !== 'EADDRINUSE' || attempt >= 10) {
                releasePort(port);
                throw error;
            }
            console.log(`Plugin port ${port} is taken by another program: trying the next one`);
        }
    }
}
function takePort() {
    while (releasedPorts.length) {
        const port = releasedPorts.shift();
        if (!portsInUse.has(port)) {
            portsInUse.add(port);
            return port;
        }
    }
    const { pluginStartingPort, pluginMaxPort } = config_1.default.collect;
    for (let port = pluginStartingPort; port <= pluginMaxPort; port += 1) {
        const isWrapping = portCounter >= pluginMaxPort || portCounter < pluginStartingPort;
        portCounter = isWrapping ? pluginStartingPort : portCounter + 1;
        if (!portsInUse.has(portCounter)) {
            portsInUse.add(portCounter);
            return portCounter;
        }
    }
    throw new Error(`All plugin ports (${pluginStartingPort} to ${pluginMaxPort}) are in use`);
}
function releasePort(port) {
    if (portsInUse.delete(port))
        releasedPorts.push(port);
}
//# sourceMappingURL=Plugin.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const http2 = require("http2");
const Certs_1 = require("./Certs");
const createHttpRequestHandler_1 = require("../lib/createHttpRequestHandler");
const createWebsocketHandler_1 = require("../lib/createWebsocketHandler");
const BaseServer_1 = require("./BaseServer");
const Http2FrameTap_1 = require("./Http2FrameTap");
// A browser's connection records a few dozen entries: one records at most this many
const maxActivityPerConnection = 1000;
const maxSessionIdsPerConnection = 50;
// closed connections kept for open sessions, at most
const maxClosedConnections = 1000;
class Http2Server extends BaseServer_1.default {
    constructor(port, routesByPath) {
        super('http2', port, routesByPath);
        this.sessions = [];
        this.connectingFrameTap = null;
    }
    async start(context) {
        await super.start(context);
        this.sessionTracker = context.sessionTracker;
        const httpRequestHandler = (0, createHttpRequestHandler_1.default)(this, context);
        const websocketHandler = (0, createWebsocketHandler_1.default)(this, context);
        const options = {
            ...(0, Certs_1.default)(),
            allowHTTP1: true, // allow http1 for older browsers
        };
        {
            const server = http2.createSecureServer(options, httpRequestHandler);
            this.tapHttp2Connections(server);
            server.on('upgrade', websocketHandler);
            server.on('checkContinue', (request, response) => {
                // an HTTP/1.1 request (allowHTTP1) has no stream or session
                const session = this.sessions.find(x => x.session === request.stream?.session);
                if (session && session.activity.length < maxActivityPerConnection) {
                    session.activity.push({
                        type: 'checkContinue',
                        data: {
                            remoteWindowSize: session.session?.state?.remoteWindowSize,
                            headers: request.headers,
                        },
                    });
                }
                response.writeContinue();
                // with a checkContinue listener, the server doesn't emit 'request': answer it here
                void httpRequestHandler(request, response);
            });
            server.on('session', session => {
                const frameTap = this.connectingFrameTap;
                this.connectingFrameTap = null;
                if (frameTap)
                    exposeSocketDetails(session, frameTap.socket);
                const sessionActivity = {
                    session,
                    id: `${session.socket.remoteAddress}:${session.socket.remotePort}`,
                    activity: [],
                    sessionIds: new Set(),
                };
                const activity = {
                    push(entry) {
                        if (sessionActivity.activity.length < maxActivityPerConnection) {
                            sessionActivity.activity.push(entry);
                        }
                    },
                };
                let hasRecordedOpeningFrames = false;
                session.on('connect', () => {
                    activity.push({
                        type: 'connect',
                        data: {
                            remoteWindowSize: session.state?.remoteWindowSize,
                        },
                    });
                });
                this.sessions.push(sessionActivity);
                session.on('ping', bytes => {
                    activity.push({
                        type: 'ping',
                        data: bytes.toString('utf8'),
                    });
                });
                session.on('close', () => {
                    activity.push({
                        type: 'close',
                        data: {
                            remoteWindowSize: session.state?.remoteWindowSize,
                        },
                    });
                    sessionActivity.isClosed = true;
                    this.removeClosedConnections();
                });
                session.on('frameError', (frameType, errorCode, streamID) => {
                    activity.push({
                        type: 'frameError',
                        data: {
                            frameType,
                            errorCode,
                            streamID,
                            remoteWindowSize: session.state?.remoteWindowSize,
                        },
                    });
                });
                session.on('remoteSettings', remoteSettings => {
                    const settings = {};
                    for (const [key, value] of Object.entries(http2.getDefaultSettings())) {
                        // aliased property
                        if (key === 'maxHeaderSize')
                            continue;
                        if (remoteSettings[key] !== value) {
                            settings[key] = remoteSettings[key];
                        }
                    }
                    activity.push({
                        type: 'remoteSettings',
                        data: {
                            settings,
                            remoteWindowSize: session.state?.remoteWindowSize,
                        },
                    });
                });
                session.on('localSettings', settings => {
                    activity.push({
                        type: 'localSettings',
                        data: {
                            settings,
                            remoteWindowSize: session.state?.remoteWindowSize,
                        },
                    });
                });
                session.on('goaway', (errorCode, lastStreamID, opaqueData) => {
                    activity.push({
                        type: 'goaway',
                        data: {
                            errorCode,
                            lastStreamID,
                            opaqueData,
                            remoteWindowSize: session.state?.remoteWindowSize,
                        },
                    });
                });
                session.on('stream', (stream, headers, flags, rawHeaders) => {
                    if (frameTap && !hasRecordedOpeningFrames) {
                        hasRecordedOpeningFrames = true;
                        // the tap keeps adding to this list until the client acknowledges the server's SETTINGS
                        activity.push({ type: 'openingFrames', data: frameTap.openingFrames });
                        activity.push({ type: 'priorityFrames', data: frameTap.priorityFrames });
                        // the opening SETTINGS and WINDOW_UPDATE come before the first HEADERS frame
                        if (frameTap.settings)
                            activity.push({ type: 'settingsFrame', data: frameTap.settings });
                        if (frameTap.connectionWindowIncrement !== undefined) {
                            activity.push({
                                type: 'connectionWindowUpdate',
                                data: frameTap.connectionWindowIncrement,
                            });
                        }
                    }
                    this.addSessionId(sessionActivity, headers[':path']);
                    const headersFrame = frameTap?.getHeadersFrame(stream.id);
                    activity.push({
                        type: 'stream',
                        data: {
                            id: stream.id,
                            authority: headers[':authority'],
                            method: headers[':method'],
                            scheme: headers[':scheme'],
                            path: headers[':path'],
                            // the pseudo-headers in the order sent, eg [':method', ':authority', ':scheme', ':path']
                            pseudoHeaderOrder: rawHeaders
                                ?.filter((x, i) => i % 2 === 0 && x.startsWith(':'))
                                .map(x => x.toLowerCase()),
                            flags,
                            // Node reports 16 for every stream since 22.23/24.2 (DEP0194). Kept as it was so
                            // older profiles still compare; the real values are in priority.
                            weight: stream.state.weight,
                            priority: headersFrame?.priority,
                            hpackOutboundSize: session.state.deflateDynamicTableSize,
                            hpackInboundSize: session.state.inflateDynamicTableSize,
                            remoteWindowSize: session.state.remoteWindowSize,
                        },
                    });
                    stream.on('streamClosed', code => {
                        activity.push({
                            type: 'streamClosed',
                            data: { code, remoteWindowSize: session.state?.remoteWindowSize },
                        });
                    });
                    stream.on('trailers', (trailers, trailerFlags) => {
                        activity.push({
                            type: 'trailers',
                            data: {
                                trailers,
                                flags: trailerFlags,
                                remoteWindowSize: session.state?.remoteWindowSize,
                            },
                        });
                    });
                });
            });
            await this.listen(server);
            this.http2Server = server;
        }
        return this;
    }
    async stop() {
        this.sessions.forEach(x => x.session.close());
        this.http2Server.close();
        console.log(`HTTPS Server closed (port: ${this.port}`);
    }
    // Notes which collect session a request on this connection was for.
    addSessionId(connection, path) {
        if (!path || connection.sessionIds.size >= maxSessionIdsPerConnection)
            return;
        const sessionId = new URLSearchParams(path.split('?')[1] ?? '').get('sessionId');
        if (sessionId && this.sessionTracker?.getSession(sessionId))
            connection.sessionIds.add(sessionId);
    }
    // A closed connection stays while a session it carried requests for is open, as the http2-session plugin saves it
    // with that session's profile. The others go, and the oldest beyond maxClosedConnections.
    removeClosedConnections() {
        let closedCount = 0;
        const kept = [];
        for (let i = this.sessions.length - 1; i >= 0; i -= 1) {
            const connection = this.sessions[i];
            if (connection.isClosed) {
                const isForOpenSession = [...connection.sessionIds].some(id => this.sessionTracker?.getSession(id));
                if (!isForOpenSession || closedCount >= maxClosedConnections)
                    continue;
                closedCount += 1;
            }
            kept.push(connection);
        }
        this.sessions = kept.reverse();
    }
    // Hand Node's http2 session a pass-through stream that records the client's frames. HTTP/1.1
    // connections keep the plain TLS socket.
    tapHttp2Connections(server) {
        const listeners = server.listeners('secureConnection');
        server.removeAllListeners('secureConnection');
        server.on('secureConnection', (socket) => {
            if (socket.alpnProtocol !== 'h2') {
                for (const listener of listeners)
                    listener.call(server, socket);
                return;
            }
            const frameTap = new Http2FrameTap_1.default(socket);
            // Node creates the session (and emits 'session') synchronously from this listener
            this.connectingFrameTap = frameTap;
            try {
                for (const listener of listeners)
                    listener.call(server, frameTap);
            }
            finally {
                this.connectingFrameTap = null;
            }
        });
    }
}
exports.default = Http2Server;
// Node wraps a non-native stream in a JSStreamSocket, which knows no peer address, TLS state or
// ALPN protocol. Request handlers read these (eg, extractRequestDetails uses remoteAddress/Port).
function exposeSocketDetails(session, tlsSocket) {
    const socket = session.socket;
    socket._peername = {
        address: tlsSocket.remoteAddress,
        family: tlsSocket.remoteFamily,
        port: tlsSocket.remotePort,
    };
    socket._sockname = { address: tlsSocket.localAddress, port: tlsSocket.localPort };
    socket.encrypted = true;
    socket.alpnProtocol = tlsSocket.alpnProtocol;
    socket.servername = tlsSocket.servername;
}
//# sourceMappingURL=Http2Server.js.map
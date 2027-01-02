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
const http = __importStar(require("http"));
const Logger_1 = __importStar(require("@stag-org/commons/lib/Logger"));
const MitmRequestContext_1 = __importDefault(require("../lib/MitmRequestContext"));
const BaseHttpHandler_1 = __importDefault(require("./BaseHttpHandler"));
const ResourceState_1 = __importDefault(require("../interfaces/ResourceState"));
const { log } = (0, Logger_1.default)(module);
class HttpUpgradeHandler extends BaseHttpHandler_1.default {
    constructor(request, clientSocket, clientHead) {
        super(request, true, null);
        this.clientSocket = clientSocket;
        this.clientHead = clientHead;
        this.ended = false;
        this.context.setState(ResourceState_1.default.ClientToProxyRequest);
        this.context.events.on(this.clientSocket, 'error', this.onError.bind(this, 'ClientToProxy.UpgradeSocketError'));
    }
    async onUpgrade() {
        try {
            const proxyToServerRequest = await this.createProxyToServerRequest();
            if (!proxyToServerRequest) {
                // no request to the server (it was blocked, or the session closed): the browser's socket closes too
                this.clientSocket.destroy();
                this.cleanup();
                return;
            }
            this.context.events.once(proxyToServerRequest, 'upgrade', (response, socket, head) => {
                this.upstream = socket;
                this.context.events.on(socket, 'error', this.onError.bind(this, 'ServerToProxy.UpgradeSocketError'));
                void this.onResponse(response, socket, head).catch(error => this.onError('Upgrade.Response', error));
            });
            this.context.events.once(proxyToServerRequest, 'response', response => {
                if (!(response instanceof http.IncomingMessage))
                    return;
                // Node already decoded chunked framing. Delimit the rejection by closing the tunnel.
                this.context.serverToProxyResponse = response;
                const rejected = new http.ServerResponse(this.context.clientToProxyRequest);
                rejected.assignSocket(this.clientSocket);
                rejected.shouldKeepAlive = false;
                const headers = { ...response.headers };
                delete headers['transfer-encoding'];
                delete headers.upgrade;
                headers.connection = 'close';
                rejected.once('finish', () => {
                    this.clientSocket.end();
                    this.context.proxyToServerMitmSocket?.close();
                    this.cleanup();
                });
                rejected.on('error', this.onError.bind(this, 'Upgrade.RejectionWrite'));
                response.on('error', this.onError.bind(this, 'Upgrade.RejectionRead'));
                rejected.writeHead(response.statusCode ?? 502, headers);
                response.pipe(rejected);
            });
            // the browser can leave before the server answers: then nothing else would close either side
            this.context.events.once(this.clientSocket, 'end', () => {
                if (this.context.serverToProxyResponse)
                    return;
                proxyToServerRequest.destroy();
                this.clientSocket.destroy();
                this.cleanup();
            });
            proxyToServerRequest.end();
        }
        catch (err) {
            this.onError('ClientToProxy.UpgradeHandlerError', err);
        }
    }
    onError(errorType, error) {
        if (this.ended)
            return;
        this.ended = true;
        const socket = this.clientSocket;
        const context = this.context;
        const url = context.url.href;
        const session = context.requestSession;
        const sessionId = session?.sessionId ?? null;
        context.setState(ResourceState_1.default.Error);
        session?.emit('http-error', { request: MitmRequestContext_1.default.toEmittedResource(context), error });
        if (!error[Logger_1.hasBeenLoggedSymbol]) {
            log.info(`MitmWebSocketUpgrade.${errorType}`, {
                sessionId,
                error,
                url,
            });
        }
        this.upstream?.destroy();
        context.proxyToServerRequest?.destroy();
        context.proxyToServerMitmSocket?.close();
        socket.destroy(error);
        this.cleanup();
    }
    async onResponse(serverResponse, serverSocket, serverHead) {
        this.context.setState(ResourceState_1.default.ServerToProxyOnResponse);
        serverSocket.pause();
        MitmRequestContext_1.default.readHttp1Response(this.context, serverResponse);
        this.context.serverToProxyResponse = serverResponse;
        const clientSocket = this.clientSocket;
        const { proxyToServerMitmSocket, requestSession, events } = this.context;
        if (!proxyToServerMitmSocket || !requestSession) {
            serverSocket.destroy();
            this.onError('ServerToProxy.UpgradeAfterClose', new Error('Upgrade response after the request closed'));
            return;
        }
        events.once(clientSocket, 'close', () => proxyToServerMitmSocket.close());
        events.once(serverSocket, 'close', () => proxyToServerMitmSocket.close());
        events.on(clientSocket, 'end', () => proxyToServerMitmSocket.close());
        events.on(serverSocket, 'end', () => proxyToServerMitmSocket.close());
        events.on(proxyToServerMitmSocket, 'close', () => {
            if (this.ended)
                return;
            this.ended = true;
            this.context.setState(ResourceState_1.default.End);
            // don't try to write again
            try {
                clientSocket.destroy();
                serverSocket.destroy();
                this.cleanup();
            }
            catch {
                // no-operation
            }
        });
        this.context.responseBodySize = 0;
        await requestSession.willSendHttpResponse(this.context);
        if (this.ended || clientSocket.destroyed || serverSocket.destroyed)
            return;
        let responseMessage = `HTTP/${serverResponse.httpVersion} ${serverResponse.statusCode} ${serverResponse.statusMessage}\r\n`;
        for (const [name, value] of Object.entries(this.context.responseHeaders ?? {})) {
            http.validateHeaderName(name);
            for (const item of Array.isArray(value) ? value : [value]) {
                http.validateHeaderValue(name, item);
                responseMessage += `${name}: ${item}\r\n`;
            }
        }
        this.context.setState(ResourceState_1.default.WriteProxyToClientResponseBody);
        clientSocket.write(`${responseMessage}\r\n`, error => {
            if (error)
                this.onError('ProxyToClient.UpgradeWriteError', error);
        });
        await requestSession.didSendHttpResponse(this.context);
        if (!serverSocket.readable || !serverSocket.writable) {
            this.context.setState(ResourceState_1.default.PrematurelyClosed);
            try {
                serverSocket.destroy();
                clientSocket.destroy();
                this.cleanup();
                return;
            }
            catch {
                // don't log if error
            }
        }
        if (serverResponse.statusCode === 101) {
            clientSocket.setNoDelay(true);
            clientSocket.setTimeout(0);
            serverSocket.setNoDelay(true);
            serverSocket.setTimeout(0);
        }
        serverSocket.pipe(clientSocket);
        clientSocket.pipe(serverSocket);
        serverSocket.resume();
        clientSocket.resume();
        if (serverHead.length > 0)
            serverSocket.unshift(serverHead);
        if (this.clientHead.length > 0)
            clientSocket.unshift(this.clientHead);
        const formattedResponse = MitmRequestContext_1.default.toEmittedResource(this.context);
        this.context.requestSession?.emit('response', formattedResponse);
        // don't log close since this stays open...
    }
    static async onUpgrade(request) {
        const handler = new HttpUpgradeHandler(request, request.socket, request.head);
        await handler.onUpgrade();
    }
}
exports.default = HttpUpgradeHandler;
//# sourceMappingURL=HttpUpgradeHandler.js.map
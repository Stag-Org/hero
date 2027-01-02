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
exports.RequestTooLargeError = void 0;
exports.commandForPath = commandForPath;
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
require("@stag-org/commons/lib/SourceMapSupport");
const TypeSerializer_1 = __importDefault(require("@stag-org/commons/lib/TypeSerializer"));
const QueryString = __importStar(require("querystring"));
const url_1 = require("url");
const Kb = 1e3;
class RequestTooLargeError extends Error {
}
exports.RequestTooLargeError = RequestTooLargeError;
function commandForPath(path) {
    return new url_1.URL(path, 'http://localhost/').pathname.replace(/^\/+|\/+$/g, '');
}
class HttpTransportToClient extends eventUtils_1.TypedEventEmitter {
    constructor(request, response) {
        super();
        this.request = request;
        this.response = response;
        this.isConnected = true;
        this.remoteId = `${request.socket.remoteAddress}:${request.socket.remotePort}`;
    }
    send(message) {
        const res = this.response;
        try {
            const payload = TypeSerializer_1.default.stringify(message);
            res.writeHead(200, {
                'Content-Type': 'text/json',
            });
            res.end(payload);
        }
        catch (err) {
            if (res.headersSent)
                res.destroy();
            else {
                res.writeHead(500);
                res.end(String(err));
            }
        }
        this.emit('disconnected');
        return Promise.resolve();
    }
    async readRequest(maxPayloadKb = 1e3, dontEmit = false) {
        const req = this.request;
        // a request received by an http server always has a url
        const url = new url_1.URL(req.url, 'http://localhost/');
        let size = 0;
        const body = [];
        const maxPayloadSize = maxPayloadKb * Kb;
        for await (const chunk of req.iterator({ destroyOnReturn: false })) {
            size += chunk.length;
            if (size > maxPayloadSize) {
                req.resume();
                throw new RequestTooLargeError('Max size exceeded!');
            }
            body.push(chunk);
        }
        let args;
        if (body.length) {
            const bodyText = Buffer.concat(body).toString();
            const mime = req.headers['content-type']?.split(';', 1)[0].trim().toLowerCase();
            if (mime === 'application/json' || mime === 'text/json') {
                args = TypeSerializer_1.default.parse(bodyText);
            }
            else {
                args = QueryString.parse(bodyText);
            }
        }
        args ??= {};
        const queryParams = Object.fromEntries(url.searchParams.entries());
        Object.assign(args, queryParams);
        let message = args;
        if (!('command' in message)) {
            const command = commandForPath(req.url);
            message = { command, args };
        }
        message.messageId ??= String((HttpTransportToClient.requestCounter += 1));
        if (!dontEmit) {
            this.emit('message', message);
        }
        return message;
    }
}
HttpTransportToClient.requestCounter = 1;
exports.default = HttpTransportToClient;
//# sourceMappingURL=HttpTransportToClient.js.map
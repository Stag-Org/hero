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
const IPendingWaitEvent_1 = require("@stag-org/commons/interfaces/IPendingWaitEvent");
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const TypeSerializer_1 = __importDefault(require("@stag-org/commons/lib/TypeSerializer"));
const http = __importStar(require("http"));
const https = __importStar(require("https"));
const RemoteError_1 = __importDefault(require("../errors/RemoteError"));
class HttpTransportToCore extends eventUtils_1.TypedEventEmitter {
    constructor(host) {
        super();
        this.isConnected = false;
        this.isDisconnecting = false;
        this.pendingRequestsToPromise = new Map();
        this.httpAgent = new http.Agent({
            keepAlive: true,
            keepAliveMsecs: 5e3,
        });
        this.httpsAgent = new https.Agent({
            keepAlive: true,
            keepAliveMsecs: 5e3,
        });
        this.host = host;
        this.disconnect = this.disconnect.bind(this);
    }
    async send(payload) {
        await this.connect();
        const message = Buffer.from(TypeSerializer_1.default.stringify(payload));
        const url = new URL(`${payload.command}`, `${this.host}/`);
        const result = await this.request(url, message, {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
            },
        });
        const responseId = payload.messageId;
        let responsePayload = {
            data: null,
            responseId,
        };
        try {
            if (!result.headers['content-type']?.includes('json')) {
                throw new RemoteError_1.default({ code: result.statusCode, message: result.body });
            }
            responsePayload = TypeSerializer_1.default.parse(result.body);
            if (responsePayload instanceof Error)
                throw responsePayload;
            if (responsePayload.responseId != null && responsePayload.responseId !== responseId) {
                throw new Error('HTTP response id does not match the request');
            }
            if (result.statusCode !== 200 && !(responsePayload.data instanceof Error)) {
                responsePayload.data = new RemoteError_1.default(responsePayload.data);
            }
            responsePayload.responseId ??= responseId;
        }
        catch (error) {
            // an unreadable response fails only this request
            responsePayload = { data: error, responseId };
        }
        this.emit('message', responsePayload);
    }
    async disconnect() {
        if (this.isDisconnecting)
            return;
        this.isDisconnecting = true;
        await Promise.allSettled(this.pendingRequestsToPromise.values());
        this.isConnected = false;
        this.isDisconnecting = false;
        this.emit('disconnected');
        return Promise.resolve();
    }
    connect() {
        if (!this.isConnected) {
            this.isConnected = true;
            this.emit('connected');
        }
        return Promise.resolve();
    }
    request(url, payload, options) {
        if (this.isDisconnecting) {
            throw new IPendingWaitEvent_1.CanceledPromiseError('Canceling request due to disconnected state');
        }
        const httpModule = url.protocol === 'https:' ? https : http;
        options = { ...options, agent: url.protocol === 'https:' ? this.httpsAgent : this.httpAgent };
        const resolvable = new Resolvable_1.default();
        const request = httpModule.request(url, options, async (res) => {
            try {
                // a response to a client request always has a status code
                const statusCode = res.statusCode;
                if (statusCode >= 300 && statusCode < 400 && res.headers.location) {
                    res.resume();
                    const redirectUrl = new URL(res.headers.location, url);
                    return resolvable.resolve(this.request(redirectUrl, payload, options));
                }
                res.once('error', resolvable.reject);
                const body = [];
                for await (const chunk of res) {
                    body.push(chunk);
                }
                resolvable.resolve({
                    body: Buffer.concat(body).toString(),
                    statusCode,
                    headers: res.headers,
                });
            }
            catch (error) {
                // a bad redirect or a broken response fails only this request
                resolvable.reject(error);
            }
        });
        this.pendingRequestsToPromise.set(request, resolvable.promise);
        // Receiving headers does not finish a request. Keep its entry until the
        // response body (or redirect chain) settles, including pre-header errors.
        const cleanup = () => {
            this.pendingRequestsToPromise.delete(request);
        };
        void resolvable.promise.then(cleanup, cleanup);
        request.setSocketKeepAlive(true);
        request.once('error', resolvable.reject);
        request.end(payload);
        return resolvable.promise;
    }
}
exports.default = HttpTransportToCore;
//# sourceMappingURL=HttpTransportToCore.js.map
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
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const HttpTransportToClient_1 = __importStar(require("./HttpTransportToClient"));
const ConnectionToClient_1 = __importDefault(require("./ConnectionToClient"));
const { log } = (0, Logger_1.default)(module);
class ApiRegistry {
    constructor(endpoints = []) {
        this.handlersByCommand = Object.create(null);
        this.maxPayloadKb = 1000;
        this.register(...endpoints);
    }
    hasHandlerForPath(path) {
        return !!this.handlersByCommand[(0, HttpTransportToClient_1.commandForPath)(path)];
    }
    register(...endpoints) {
        for (const endpoint of endpoints) {
            this.handlersByCommand[endpoint.command] = endpoint.handler.bind(endpoint);
        }
    }
    createConnection(transport, handlerMetadata) {
        const connection = new ConnectionToClient_1.default(transport, this.handlersByCommand);
        connection.handlerMetadata = handlerMetadata;
        return connection;
    }
    async handleHttpRoute(req, res) {
        const startTime = Date.now();
        const transport = new HttpTransportToClient_1.default(req, res);
        let apiRequest;
        try {
            apiRequest = await transport.readRequest(this.maxPayloadKb);
        }
        catch (error) {
            if (!res.destroyed && !res.headersSent) {
                const tooLarge = error instanceof HttpTransportToClient_1.RequestTooLargeError;
                res.writeHead(tooLarge ? 413 : 400, { 'content-type': 'application/json' });
                res.end(JSON.stringify({
                    data: { message: tooLarge ? 'Request body too large' : 'Invalid request' },
                }));
            }
            return true;
        }
        const { command, messageId } = apiRequest;
        const handler = this.handlersByCommand[command];
        if (!handler)
            return false;
        const logger = log.createChild(module, {
            remote: transport.remoteId,
            messageId,
            command,
        });
        let data;
        let errorAsData = false;
        try {
            logger.info(`api/${apiRequest.command}`, {
                path: req.url,
                apiRequest,
            });
            let args = apiRequest.args;
            if (!Array.isArray(args))
                args = [apiRequest.args];
            const handlerMetadata = this.apiHandlerMetadataFn
                ? this.apiHandlerMetadataFn(apiRequest, logger, transport.remoteId)
                : { logger };
            data = await handler(...args, handlerMetadata);
            errorAsData = data instanceof Error;
        }
        catch (error) {
            logger.error(`api/${apiRequest.command}:ERROR`, {
                error,
            });
            data = error;
        }
        await transport.send({
            responseId: messageId,
            ...(errorAsData ? { errorAsData: true } : {}),
            data,
        });
        logger.stats(`api/${apiRequest.command}:END`, { data, millis: Date.now() - startTime });
        return true;
    }
}
exports.default = ApiRegistry;
//# sourceMappingURL=ApiRegistry.js.map
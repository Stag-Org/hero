"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const addGlobalInstance_1 = __importDefault(require("@stag-org/commons/lib/addGlobalInstance"));
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
require("@stag-org/commons/lib/SourceMapSupport");
let counter = 0;
class EmittingTransportToClient extends eventUtils_1.TypedEventEmitter {
    constructor() {
        super(...arguments);
        this.remoteId = String((counter += 1));
        this.isConnected = true;
    }
    send(message) {
        this.emit('outbound', message);
        return Promise.resolve();
    }
}
exports.default = EmittingTransportToClient;
(0, addGlobalInstance_1.default)(EmittingTransportToClient);
//# sourceMappingURL=EmittingTransportToClient.js.map
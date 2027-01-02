"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const TypeSerializer_1 = __importDefault(require("@stag-org/commons/lib/TypeSerializer"));
const EmittingTransportToClient_1 = __importDefault(require("./EmittingTransportToClient"));
const EmittingTransportToCore_1 = __importDefault(require("./EmittingTransportToCore"));
class TransportBridge {
    constructor(shouldSerialize = false, serializationMarker = 'DIRECT') {
        this.shouldSerialize = shouldSerialize;
        this.serializationMarker = serializationMarker;
        this.transportToClient = new EmittingTransportToClient_1.default();
        this.transportToCore = new EmittingTransportToCore_1.default();
        this.transportToClient.on('disconnected', () => {
            this.transportToClient.isConnected = false;
            if (this.transportToCore.isConnected)
                this.transportToCore.disconnect();
        });
        this.transportToCore.on('disconnected', () => {
            if (this.transportToClient.isConnected)
                this.transportToClient.emit('disconnected');
        });
        this.transportToCore.on('connected', () => {
            this.transportToClient.isConnected = true;
        });
        this.transportToClient.on('outbound', msg => this.sendToTransport(msg, this.transportToCore));
        this.transportToCore.on('outbound', msg => this.sendToTransport(msg, this.transportToClient));
    }
    async sendToTransport(message, transport) {
        await new Promise(process.nextTick);
        if (!this.transportToClient.isConnected || !this.transportToCore.isConnected)
            return;
        try {
            if (this.shouldSerialize) {
                message = TypeSerializer_1.default.parse(TypeSerializer_1.default.stringify(message), this.serializationMarker);
            }
            transport.emit('message', message);
        }
        catch (error) {
            // close only this connection when a message can't be delivered
            this.transportToClient.emit('disconnected', error);
        }
    }
}
exports.default = TransportBridge;
//# sourceMappingURL=TransportBridge.js.map
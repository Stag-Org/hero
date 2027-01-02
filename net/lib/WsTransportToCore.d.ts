import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import ITransport, { ITransportEvents } from '../interfaces/ITransport';
export default class WsTransportToCore extends TypedEventEmitter<ITransportEvents> implements ITransport {
    private readonly options;
    host?: string;
    get isConnected(): boolean;
    isDisconnecting: boolean;
    private connectPromise?;
    private webSocket?;
    private events;
    readonly hostPromise: Promise<void>;
    constructor(host: string | Promise<string>, options?: {
        authToken?: string;
        maxResponseBytes?: number;
    });
    send(payload: any): Promise<void>;
    disconnect(): void;
    connect(timeoutMs?: number): Promise<void>;
    private onMessage;
    private setHost;
}

import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
export interface IWebsocketMessage {
    resourceId: number;
    messageId: number;
    timestamp: number;
    message: string | Buffer;
    source: 'server' | 'client';
}
export default class WebsocketMessages extends TypedEventEmitter<{
    new: {
        lastCommandId: number | undefined;
        message: IWebsocketMessage;
    };
}> {
    private readonly websocketMessages;
    private websocketListeners;
    private messageIdCounter;
    private logger;
    constructor(logger: IBoundLog);
    cleanup(): void;
    getMessages(resourceId: number): IWebsocketMessage[];
    listen(resourceId: number, listenerFn: (message: IWebsocketMessage) => any): void;
    unlisten(resourceId: number, listenerFn: (message: IWebsocketMessage) => any): void;
    record(event: {
        resourceId: number | undefined;
        isFromServer: boolean;
        message: string | Buffer;
        lastCommandId: number | undefined;
        timestamp: number;
    }, isMitmEnabled: boolean): IWebsocketMessage | undefined;
}

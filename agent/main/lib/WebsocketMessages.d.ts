import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
export interface IWebsocketMessage {
    resourceId: number;
    messageId: number;
    timestamp: number;
    message: string | Buffer;
    source: 'server' | 'client';
}
interface IFrameRecord {
    resourceId: number | undefined;
    browserRequestId?: string;
    isFromServer: boolean;
    message: string | Buffer;
    lastCommandId: number | undefined;
    timestamp: number;
}
export default class WebsocketMessages extends TypedEventEmitter<{
    new: {
        lastCommandId: number | undefined;
        message: IWebsocketMessage;
    };
}> {
    private readonly websocketMessages;
    private websocketListeners;
    private pending;
    private pendingBytes;
    private messageIdCounter;
    private logger;
    constructor(logger: IBoundLog);
    cleanup(): void;
    getMessages(resourceId: number): IWebsocketMessage[];
    listen(resourceId: number, listenerFn: (message: IWebsocketMessage) => any): void;
    unlisten(resourceId: number, listenerFn: (message: IWebsocketMessage) => any): void;
    onUpgrade(browserRequestId: string, resourceId: number): void;
    private removePending;
    record(event: IFrameRecord, isMitmEnabled: boolean): IWebsocketMessage | undefined;
}
export {};

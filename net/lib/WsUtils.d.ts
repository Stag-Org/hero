import WebSocket = require('ws');
export declare function isWsOpen(ws: WebSocket | null | undefined): ws is WebSocket;
export declare function wsSend(ws: WebSocket, json: string): Promise<void>;
export declare function sendWsCloseUnexpectedError(ws: WebSocket | null | undefined, message: string): void;

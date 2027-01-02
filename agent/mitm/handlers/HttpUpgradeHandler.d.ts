import * as net from 'net';
import BaseHttpHandler from './BaseHttpHandler';
import { IMitmRequestStart } from '../interfaces/IMitmRequestContext';
export default class HttpUpgradeHandler extends BaseHttpHandler {
    readonly clientSocket: net.Socket;
    readonly clientHead: Buffer;
    private ended;
    private upstream?;
    constructor(request: Omit<IMitmRequestStart, 'proxyToClientResponse'>, clientSocket: net.Socket, clientHead: Buffer);
    onUpgrade(): Promise<void>;
    protected onError(errorType: string, error: Error): void;
    private onResponse;
    static onUpgrade(request: Omit<IMitmRequestStart, 'proxyToClientResponse'> & {
        socket: net.Socket;
        head: Buffer;
    }): Promise<void>;
}

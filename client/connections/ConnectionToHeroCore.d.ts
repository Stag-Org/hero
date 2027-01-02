import ICoreCommandRequestPayload from '@stag-org/hero-interfaces/ICoreCommandRequestPayload';
import ICoreListenerPayload from '@stag-org/hero-interfaces/ICoreListenerPayload';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import { ConnectionToCore } from '@stag-org/net';
import ICoreResponsePayload from '@stag-org/net/interfaces/ICoreResponsePayload';
import ITransport from '@stag-org/net/interfaces/ITransport';
import { IConnectAction } from '@stag-org/net/lib/ConnectionToCore';
import IConnectionToCoreOptions from '../interfaces/IConnectionToCoreOptions';
import CallsiteLocator from '../lib/CallsiteLocator';
import CoreCommandQueue from '../lib/CoreCommandQueue';
import CoreSession from '../lib/CoreSession';
export default class ConnectionToHeroCore extends ConnectionToCore<any, {}> {
    readonly commandQueue: CoreCommandQueue;
    options: IConnectionToCoreOptions;
    private coreSessions;
    private queuesStopped;
    constructor(transport: ITransport, options?: Omit<IConnectionToCoreOptions, 'host'>, callsiteLocator?: CallsiteLocator);
    sendRequest(payload: Omit<ICoreCommandRequestPayload, 'messageId' | 'sendTime'>, timeoutMs?: number): Promise<ICoreResponsePayload<any, any>['data']>;
    hasActiveSessions(): boolean;
    createSession(options: ISessionCreateOptions, callsiteLocator: CallsiteLocator, signal?: AbortSignal): Promise<CoreSession | null>;
    getSession(sessionId: string): CoreSession | undefined;
    logUnhandledError(error: Error): Promise<void>;
    protected afterConnect(connectAction: IConnectAction): Promise<void>;
    protected afterDisconnectHook(): Promise<void>;
    protected beforeDisconnect(disconnectAction: IConnectAction): Promise<void>;
    protected onEvent(payload: ICoreListenerPayload): void;
    static remote(address: string, authToken?: string): ConnectionToHeroCore;
    static resolveHost(host: string): string;
}

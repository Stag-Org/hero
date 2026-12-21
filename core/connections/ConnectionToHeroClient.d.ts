import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import ICoreCommandRequestPayload from '@stag-org/hero-interfaces/ICoreCommandRequestPayload';
import ICoreListenerPayload from '@stag-org/hero-interfaces/ICoreListenerPayload';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import ISessionMeta from '@stag-org/hero-interfaces/ISessionMeta';
import IConnectionToClient, { IConnectionToClientEvents } from '@stag-org/net/interfaces/IConnectionToClient';
import ITransport from '@stag-org/net/interfaces/ITransport';
import HeroCore from '../index';
import { ICommandableTarget } from '../lib/CommandRunner';
export default class ConnectionToHeroClient extends TypedEventEmitter<IConnectionToClientEvents> implements IConnectionToClient<any, {}>, ICommandableTarget {
    readonly transport: ITransport;
    private core;
    disconnectPromise: Promise<void> | null;
    private get autoShutdownMillis();
    private autoShutdownTimer?;
    private readonly sessionIdToRemoteEvents;
    private readonly accessibleSessionIds;
    private activeCommandMessageIds;
    constructor(transport: ITransport, core: HeroCore | null);
    handleRequest(payload: ICoreCommandRequestPayload): Promise<void>;
    connect(options?: {
        maxConcurrentClientCount?: number;
        version?: string;
    }): Promise<{
        maxConcurrency: number;
    }>;
    logUnhandledError(error: Error, fatalError?: boolean): void;
    disconnect(fatalError?: Error): Promise<void>;
    isActive(): boolean;
    isAllowedCommand(method: string): boolean;
    sendEvent(message: ICoreListenerPayload): void;
    createSession(options?: ISessionCreateOptions): Promise<ISessionMeta & {
        sessionToken: string;
    }>;
    private recordCommands;
    private canAccessSession;
    private assertCanReadSession;
    private assertCanOpenSession;
    private executeCommand;
    private disconnectIfInactive;
    private checkForAutoShutdown;
    private isLaunchError;
    private requireCore;
    private serializeToMetadata;
    private serializeError;
}

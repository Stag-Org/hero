import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import ICoreCommandRequestPayload from '@stag-org/hero-interfaces/ICoreCommandRequestPayload';
import ICoreListenerPayload from '@stag-org/hero-interfaces/ICoreListenerPayload';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import ISessionMeta from '@stag-org/hero-interfaces/ISessionMeta';
import IConnectionToClient, { IConnectionToClientEvents } from '@stag-org/net/interfaces/IConnectionToClient';
import ITransport from '@stag-org/net/interfaces/ITransport';
import HeroCore from '../index';
import { ICommandableTarget } from '../lib/CommandRunner';
export interface IConnectionToHeroClientOptions {
    /**
     * The client is the program that runs Core, in the same process. Leave it unset (untrusted) for a connection that
     * carries another program's messages, whatever its transport or address: a bridge can relay network traffic, and a
     * reverse proxy makes remote clients look local.
     */
    trusted?: boolean;
}
export default class ConnectionToHeroClient extends TypedEventEmitter<IConnectionToClientEvents> implements IConnectionToClient<any, {}>, ICommandableTarget {
    readonly transport: ITransport;
    private core;
    disconnectPromise: Promise<void> | null;
    /**
     * The program that runs Core made this connection to itself (for example through a TransportBridge), so the
     * client and Core are one program. Only the code that adds the connection sets it: see HeroCore.addConnection.
     */
    readonly isTrusted: boolean;
    private get autoShutdownMillis();
    private readonly pendingFinalizations;
    private readonly pendingCreations;
    private autoShutdownTimer?;
    private readonly sessionIdToRemoteEvents;
    private readonly sessionTokenHashes;
    private readonly failedSessionDbPaths;
    private activeCommandMessageIds;
    constructor(transport: ITransport, core: HeroCore | null, options?: IConnectionToHeroClientOptions);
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
        lastCommandId?: number;
    }>;
    private startSession;
    private recordCommands;
    private canAccessSession;
    private assertCanReadSession;
    /**
     * Checks that this connection created the session whose database is at dbPath, or presents its sessionToken, and
     * returns its sessionTokenHash. With `ifStored`, a dbPath that holds no database passes.
     * With `ifUnrecorded`, so does a database with no session record (one left by this connection's failed session).
     */
    private assertCanOpenSession;
    private executeCommand;
    private disconnectIfInactive;
    private checkForAutoShutdown;
    private isLaunchError;
    private requireCore;
    private serializeToMetadata;
    private serializeError;
}

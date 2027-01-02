import RequestSession from '@stag-org/unblocked-agent-mitm/handlers/RequestSession';
import IUserProfile from '@stag-org/hero-interfaces/IUserProfile';
import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import ISessionMeta from '@stag-org/hero-interfaces/ISessionMeta';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import { ISessionSummary } from '@stag-org/hero-interfaces/ICorePlugin';
import IHeroMeta from '@stag-org/hero-interfaces/IHeroMeta';
import IDetachedElement from '@stag-org/hero-interfaces/IDetachedElement';
import IDataSnippet from '@stag-org/hero-interfaces/IDataSnippet';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import IDetachedResource from '@stag-org/hero-interfaces/IDetachedResource';
import Agent from '@stag-org/unblocked-agent/lib/Agent';
import Resources from '@stag-org/unblocked-agent/lib/Resources';
import WebsocketMessages from '@stag-org/unblocked-agent/lib/WebsocketMessages';
import BrowserContext from '@stag-org/unblocked-agent/lib/BrowserContext';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import IViewport from '@stag-org/unblocked-specification/agent/browser/IViewport';
import Tab from './Tab';
import CommandRecorder from './CommandRecorder';
import CorePlugins from './CorePlugins';
import Core from '../index';
import SessionDb from '../dbs/SessionDb';
import { ICommandableTarget } from './CommandRunner';
import Commands from './Commands';
import { IRemoteEmitFn, IRemoteEventListener } from '../interfaces/IRemoteEventListener';
import { IOutputChangeRecord } from '../models/OutputTable';
import DirectRequests from './DirectRequests';
import { IHttpRequestInit, IHttpResponse } from '@stag-org/hero-interfaces/IHttpRequest';
export default class Session extends TypedEventEmitter<{
    closing: void;
    closed: {
        waitForPromise?: Promise<any>;
    };
    resumed: void;
    'will-close': {
        waitForPromise?: Promise<any>;
    };
    'kept-alive': {
        message: string;
    };
    'tab-created': {
        tab: Tab;
    };
    'all-tabs-closed': void;
    output: {
        changes: IOutputChangeRecord[];
    };
    'collected-asset': {
        type: 'resource' | 'snippet' | 'element';
        asset: IDataSnippet | IDetachedElement | IDetachedResource;
    };
}> implements ICommandableTarget, IRemoteEventListener {
    readonly options: ISessionCreateOptions;
    core: Core;
    static events: TypedEventEmitter<{
        new: {
            session: Session;
        };
        closed: {
            id: string;
            databasePath: string;
        };
    }>;
    private static readonly owned;
    private readonly closedTabResults;
    private finalization?;
    private static readonly byId;
    private readonly forwardedKeepAliveIds;
    readonly id: string;
    plugins: CorePlugins;
    get browserEngine(): IBrowserEngine | undefined;
    get userProfile(): IUserProfile | undefined;
    get mode(): ISessionCreateOptions['mode'];
    get viewport(): IViewport | undefined;
    readonly createdTime: number;
    bypassResourceRegistrationForHost?: URL;
    get mitmRequestSession(): RequestSession;
    browserContext?: BrowserContext;
    commands: Commands;
    db: SessionDb;
    get resources(): Resources;
    get websocketMessages(): WebsocketMessages;
    tabsById: Map<number, Tab>;
    get isClosing(): boolean;
    get emulationProfile(): IEmulationProfile;
    awaitedEventEmitter: TypedEventEmitter<{
        close: void;
        'rerun-stderr': string;
        'rerun-stdout': string;
        'rerun-kept-alive': void;
    }>;
    agent: Agent;
    /**
     * Returned only to the connection that creates this session. Another connection must present it to resume this
     * session or read its data.
     */
    readonly sessionToken: string;
    readonly sessionTokenHash: string;
    readonly readableSessionIds: Map<string, string>;
    protected readonly logger: IBoundLog;
    protected hasLoadedUserProfile: boolean;
    protected directRequests?: DirectRequests;
    protected commandRecorder: CommandRecorder;
    protected _isClosing: boolean;
    protected isResettingState: boolean;
    protected readonly logSubscriptionId: number;
    protected events: EventSubscriber;
    private get sessionRegistry();
    protected constructor(options: ISessionCreateOptions, core: Core, isTrustedClient?: boolean, sessionToken?: string);
    getSummary(): ISessionSummary;
    isAllowedCommand(method: string): boolean;
    shouldWaitForCommandLock(method: string): boolean;
    getTab(id: number): Tab | undefined;
    newTab(): Promise<Tab | null>;
    getTabs(): Promise<Tab[]>;
    flush(): Promise<void>;
    getHeroMeta(): Promise<IHeroMeta>;
    setSnippet(key: string, value: any, timestamp: number): Promise<void>;
    getCollectedAssetNames(fromSessionId: string): Promise<{
        resources: string[];
        elements: string[];
        snippets: string[];
    }>;
    getSnippets(fromSessionId: string, name: string): Promise<IDataSnippet[]>;
    getDetachedResources(fromSessionId: string, name: string): Promise<IDetachedResource[]>;
    getDetachedElements(fromSessionId: string, name: string): Promise<IDetachedElement[]>;
    private readAssets;
    /** The path the session reads another session's database from, when it is not in Core's default directory. */
    getCustomSessionPath(sessionId: string): string | undefined;
    /**
     * Send an HTTP request with this session's identity (TLS, HTTP/2 settings, headers, cookies, proxy) and no tab.
     * Works with and without a browser (mode: 'browserless').
     */
    request(url: string, init?: IHttpRequestInit): Promise<IHttpResponse>;
    /**
     * The browser-level DevTools WebSocket URL of a session created with `allowExternalDriver` (#55),
     * for Patchright's `chromium.connectOverCDP` or Puppeteer's `connect`. Chrome binds it to 127.0.0.1.
     */
    getCdpEndpoint(): Promise<string>;
    openBrowser(): Promise<void>;
    exportUserProfile(): Promise<IUserProfile>;
    /** Resolves null in browserless mode, which has no browser to open a tab in. */
    createTab(): Promise<Tab | null>;
    getLastActiveTab(): Tab | null;
    resetStorage(): Promise<void>;
    closeTabs(): Promise<void>;
    /** Concurrent callers wait for the same finalization, including registry cleanup. */
    close(force?: boolean): Promise<{
        didKeepAlive: boolean;
        message?: string;
    } | undefined>;
    static closeForCore(core: Core): Promise<Error[]>;
    private finalizeSession;
    addRemoteEventListener(type: keyof Session['awaitedEventEmitter']['EventTypes'], emitFn: IRemoteEmitFn): Promise<{
        listenerId: string;
    }>;
    removeRemoteEventListener(listenerId: string): Promise<any>;
    recordOutput(...changes: IOutputChangeRecord[]): Promise<void>;
    pauseCommands(): Promise<void>;
    resumeCommands(): Promise<void>;
    /** The session's browser context. Throws for a browserless session or one whose browser is not open. */
    requireBrowserContext(): BrowserContext;
    protected assignId(sessionId?: string): string;
    protected activateAgent(options: ISessionCreateOptions): void;
    private willClose;
    private keepAlive;
    private resume;
    private releaseUnstartedSession;
    private cleanup;
    private onResource;
    private onWebsocketMessage;
    private onCookieChange;
    private onResourceNeedsMerge;
    private onBrowserLoadedResource;
    private onBrowserRequestedResource;
    private onDevtoolsMessage;
    private listenForNetworkEvents;
    private onResourceStates;
    private onSocketClose;
    private onSocketConnect;
    private recordSocket;
    private onNewTab;
    private registerTab;
    private recordLog;
    private recordTab;
    private getConfiguration;
    private recordSession;
    static restoreOptionsFromSessionRecord(options: ISessionCreateOptions, resumeSessionId: string, core: Core): Promise<ISessionCreateOptions>;
    /**
     * Creates or resumes a session. isTrustedClient: the client is the program that runs Core, so it may choose how
     * Chrome launches (see ConnectionToHeroClient.isTrusted). sessionToken: the token of a session this call creates. The
     * connection makes it first, so it knows it if the session fails.
     */
    static create(options: ISessionCreateOptions, core: Core, isTrustedClient?: boolean, sessionToken?: string, signal?: AbortSignal): Promise<{
        session: Session;
        tab: Tab | null;
        isSessionResume: boolean;
    }>;
    /**
     * The path of a session's database: in a client-provided sessionDbDirectory (resolved as the constructor does), or
     * in Core's default directory.
     */
    static getDbPath(sessionId: string, core: Core, sessionDbDirectory?: string): string;
    /**
     * Finds the session whose database is at dbPath, open or stored, and returns its sessionTokenHash and whether the
     * database has a session record. Returns null if there is no database at dbPath.
     */
    static findSessionTokenHash(sessionId: string, dbPath: string, core: Core): Promise<{
        sessionTokenHash?: string;
        isRecorded: boolean;
    } | null>;
    static get(sessionId: string | undefined): Session | undefined;
    static getTab(meta: ISessionMeta): Tab | undefined;
    static hasKeepAliveSessions(): boolean;
    static sessionsWithBrowserId(browserId: string): Session[];
}

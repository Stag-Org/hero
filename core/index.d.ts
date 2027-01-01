import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import ICoreConfigureOptions from '@stag-org/hero-interfaces/ICoreConfigureOptions';
import { ICorePluginClass } from '@stag-org/hero-interfaces/ICorePlugin';
import { IPluginClass } from '@stag-org/hero-interfaces/IPlugin';
import ITransport from '@stag-org/net/interfaces/ITransport';
import BrowserContext from '@stag-org/unblocked-agent/lib/BrowserContext';
import Pool from '@stag-org/unblocked-agent/lib/Pool';
import { LocationTrigger } from '@stag-org/unblocked-specification/agent/browser/Location';
import { IUnblockedPluginClass } from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
import ConnectionToHeroClient, { IConnectionToHeroClientOptions } from './connections/ConnectionToHeroClient';
import ISessionRegistry from './interfaces/ISessionRegistry';
import Session from './lib/Session';
import Tab from './lib/Tab';
import CoreServer, { ICoreServerOptions } from './lib/CoreServer';
export { Tab, Session, LocationTrigger, CoreServer, ICoreServerOptions };
export type THeroCoreEvents = Pick<Pool['EventTypes'], 'browser-has-no-open-windows' | 'browser-launched' | 'all-browsers-closed'>;
import { IChallengeDetector } from '@stag-org/unblocked-specification/agent/browser/IChallenge';
import { IChallengeHandler } from './lib/challenges/TabChallenges';
export default class HeroCore extends TypedEventEmitter<THeroCoreEvents & {
    close: void;
}> {
    readonly options: ICoreConfigureOptions;
    /**
     * Lets a client ask Core to load (require) plugins by module name or path. Off by default: Core only loads
     * plugins registered on it with HeroCore.use(). Turn it on only when every client that connects to Core is trusted
     * to run code on the machine running Core.
     */
    static allowDynamicPluginLoading: boolean;
    /**
     * A session's sessionDbDirectory must be inside Core's dataDir unless this is true.
     * Turn it on only when every client that connects to Core is trusted with the file system of the machine running Core.
     */
    static allowSessionDbDirectoryOutsideDataDir: boolean;
    /**
     * The unpacked Chrome extensions a session loads (its `extensions` option) must be inside Core's dataDir unless this
     * is true. An extension runs code in the browser, so turn it on only when every client that connects to Core is
     * trusted with the file system of the machine running Core.
     */
    static allowExtensionsOutsideDataDir: boolean;
    /**
     * A connection can only drive the sessions it created, and resume or read another session only with that
     * session's sessionToken, unless this is true. Turn it on only when every client that connects to Core is trusted
     * with every session.
     */
    static allowSessionAccessFromAnyConnection: boolean;
    /**
     * A client cannot choose how Core launches Chrome (the browserEngine, its executablePath and launchArguments,
     * proxyPort, noChromeSandbox, useRemoteDebuggingPort and allowExternalDriver) unless this is true. Turn it on only
     * when every client that connects to Core is trusted to run programs on the machine running Core.
     */
    static allowClientLaunchOptions: boolean;
    /**
     * A tab opens only http, https, data and about:blank urls unless this is true. Turn it on only when every client
     * that connects to Core is trusted to read the files of the machine running Core.
     */
    static allowAnyNavigationScheme: boolean;
    /** Core plugins every session gets. The ad blocker only activates for a session that sets `blockAds`. */
    static defaultCorePluginsById: {
        [id: string]: ICorePluginClass;
    };
    static events: TypedEventEmitter<THeroCoreEvents>;
    static defaultUnblockedPlugins: IUnblockedPluginClass[];
    static onShutdown: () => void;
    /**
     * Recognise challenge pages (interstitials and widgets). Add your own detectors to this list. See
     * docs/advanced-concepts/challenges.md.
     */
    static challengeDetectors: IChallengeDetector[];
    /**
     * Hand a challenge to your own code (eg, an outside solving service) when a tab waits for it. Return an outcome
     * to end Hero's handling, or nothing to let Hero wait it out (and click a widget's checkbox once).
     */
    static onChallenge?: IChallengeHandler;
    static dataDir: string;
    static instances: HeroCore[];
    private static didRegisterSignals;
    private static isShutdownRegistered;
    private static idCounter;
    private static isShuttingDown;
    get defaultUnblockedPlugins(): IUnblockedPluginClass[];
    set defaultUnblockedPlugins(value: IUnblockedPluginClass[]);
    get dataDir(): string;
    sessionRegistry: ISessionRegistry;
    readonly connections: Set<ConnectionToHeroClient>;
    corePluginsById: {
        [id: string]: ICorePluginClass;
    };
    readonly pool: Pool;
    id: number;
    isClosing: Promise<void> | null;
    clearIdleConnectionsAfterMillis: number;
    private isStarting;
    private networkDb;
    private utilityBrowserContext;
    constructor(options?: ICoreConfigureOptions);
    /**
     * Adds a client's connection. Pass `{ trusted: true }` only for a connection the program that runs Core makes to
     * itself, such as a TransportBridge to a Hero in the same process. CoreServer never sets it.
     */
    addConnection(transportToClient?: ITransport, options?: IConnectionToHeroClientOptions): ConnectionToHeroClient;
    /**
     * Resolves a client-provided sessionDbDirectory against Core's dataDir. Throws if it is outside the dataDir,
     * unless HeroCore.allowSessionDbDirectoryOutsideDataDir is true.
     */
    resolveSessionDbDirectory(sessionDbDirectory: string): string;
    /**
     * Resolves the folders of a session's unpacked Chrome extensions against Core's dataDir and checks that each has
     * a manifest.json. Throws if a folder is outside the dataDir, unless HeroCore.allowExtensionsOutsideDataDir is true.
     */
    resolveExtensionPaths(extensions: string[]): string[];
    getUtilityContext(): Promise<BrowserContext>;
    start(): Promise<void>;
    close(): Promise<void>;
    use(PluginObject: string | ICorePluginClass | {
        [name: string]: IPluginClass;
    }): void;
    private resolveInsideDataDir;
    static start(options?: ICoreConfigureOptions): Promise<HeroCore>;
    static addConnection(transportToClient?: ITransport, options?: IConnectionToHeroClientOptions): ConnectionToHeroClient;
    static shutdown(): Promise<any>;
    static use(PluginObject: string | ICorePluginClass | {
        [name: string]: IPluginClass;
    }): void;
    private static registerSignals;
}

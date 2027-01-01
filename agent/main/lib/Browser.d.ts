import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import IBrowser, { IBrowserEvents } from '@stag-org/unblocked-specification/agent/browser/IBrowser';
import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import IBrowserUserConfig from '@stag-org/unblocked-specification/agent/browser/IBrowserUserConfig';
import { IBrowserContextHooks } from '@stag-org/unblocked-specification/agent/hooks/IBrowserHooks';
import { IBrowserHooks, IHooksProvider } from '@stag-org/unblocked-specification/agent/hooks/IHooks';
import Protocol from 'devtools-protocol';
import IConnectionTransport from '../interfaces/IConnectionTransport';
import BrowserContext, { IBrowserContextCreateOptions } from './BrowserContext';
import DevtoolsSession from './DevtoolsSession';
import Page, { IPageCreateOptions } from './Page';
import TargetInfo = Protocol.Target.TargetInfo;
export default class Browser extends TypedEventEmitter<IBrowserEvents> implements IBrowser {
    private debugLog;
    static readonly minExtensionsMajorVersion = 146;
    static copyEngine(engine: IBrowserEngine): IBrowserEngine;
    devtoolsSession: DevtoolsSession;
    readonly id: string;
    readonly engine: IBrowserEngine;
    readonly browserContextsById: Map<string, BrowserContext>;
    hooks: IBrowserHooks;
    readonly configuration: Promise<void>;
    get name(): string;
    get fullVersion(): string;
    get majorVersion(): number;
    get supportsBrowserContextProxy(): boolean;
    /** Unpacked extensions this browser loads at launch (absolute paths), and the ids Chrome gave them. */
    readonly extensions: string[];
    readonly extensionIdsByPath: Record<string, string>;
    /** Equal for browsers that load the same extensions: only those may share a browser. */
    get extensionsKey(): string;
    /**
     * The browser-level DevTools WebSocket URL, when Chrome was started with a debugging port
     * (useRemoteDebuggingPort or allowExternalDriver). Chrome binds that port to 127.0.0.1.
     */
    get remoteDebuggingUrl(): Promise<string> | undefined;
    launchPromise: Resolvable<void | Error>;
    rendering?: {
        renderer: string;
        isSoftware: boolean;
    };
    isLaunchStarted: boolean;
    /**
     * Another CDP client may drive this browser (#55): it is never shared with another session.
     */
    readonly allowExternalDriver: boolean;
    private isShuttingDown?;
    readonly usesDefaultContext: boolean;
    private temporaryProfile?;
    private hasShutDown;
    private virtualDisplay?;
    private virtualDisplayRelease?;
    private connection?;
    private process?;
    private version?;
    private preferencesInterceptor?;
    private browserContextCreationHooks?;
    private connectOnlyToPageTargets?;
    private get defaultBrowserContext();
    constructor(engine: IBrowserEngine, hooks?: IHooksProvider, browserUserConfig?: IBrowserUserConfig, debugLog?: boolean);
    connect(transport: IConnectionTransport): Promise<Browser>;
    launch(): Promise<Browser>;
    newContext(options?: IBrowserContextCreateOptions): Promise<BrowserContext>;
    connectToPage(targetId: string, options: IPageCreateOptions, hooks?: IBrowserContextHooks): Promise<Page | undefined>;
    getAllPageTargets(): Promise<TargetInfo[]>;
    getBrowserContext(id: string | undefined): BrowserContext | undefined;
    isEqualEngine(engine: IBrowserEngine): boolean;
    private didNotifyClose;
    private notifyClosed;
    close(): Promise<void | Error>;
    private shutDown;
    get canReuse(): boolean;
    isConnected(): boolean;
    setUserDataDir(): void;
    protected bindDevtoolsEvents(): void;
    protected testConnection(): Promise<void>;
    /**
     * Branded Chrome ignores --load-extension since Chrome 137; DevTools' Extensions.loadUnpacked is
     * the supported route. enableInIncognito lets the extension run in the off-the-record contexts Hero gives each
     * session (Chrome 158 honours it; without it content scripts run only in the default context).
     * Chrome added enableInIncognito in 146; older Chrome ignores it, so the extension would load but never run.
     */
    private loadExtensions;
    private applyDefaultLaunchArgs;
    private onAttachedToTarget;
    private onTargetInfoChanged;
    private onTargetCreated;
    private onTargetDestroyed;
    private onTargetCrashed;
    private onDetachedFromTarget;
    private onNewContext;
    /** Logs whether Chrome renders on a GPU or in software (SwiftShader, llvmpipe). */
    private logRendering;
    /** Chrome's environment: on Hero's virtual display (displayMode "virtual"), its DISPLAY. */
    private getProcessEnv;
    private releaseVirtualDisplay;
}

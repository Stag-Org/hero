import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import '@stag-org/commons/lib/SourceMapSupport';
import { RequestSession } from '@stag-org/unblocked-agent-mitm';
import { IHooksProvider } from '@stag-org/unblocked-specification/agent/hooks/IHooks';
import IEmulationProfile, { IEmulationOptions } from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import { IUnblockedPluginClass, PluginConfigs } from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
import ICommandMarker from '../interfaces/ICommandMarker';
import Browser from './Browser';
import BrowserContext from './BrowserContext';
import Page from './Page';
import Plugins from './Plugins';
import Pool from './Pool';
export interface IAgentCreateOptions extends Omit<IEmulationProfile, keyof IEmulationOptions> {
    id?: string;
    plugins?: IUnblockedPluginClass[];
    pluginConfigs?: PluginConfigs;
    commandMarker?: ICommandMarker;
}
export default class Agent extends TypedEventEmitter<{
    close: void;
}> {
    private readonly options;
    readonly id: string;
    browserContext: BrowserContext | null;
    readonly pool: Pool;
    readonly logger: IBoundLog;
    readonly plugins: Plugins;
    get emulationProfile(): IEmulationProfile;
    /**
     * The agent's network stack. Its DNS, TCP and TLS settings come from hooks that run when it is created, so it is
     * created on first use (at the latest when the agent opens), after plugins such as Hero's Core plugins are hooked.
     */
    get mitmRequestSession(): RequestSession;
    get isIncognito(): boolean;
    private requestSession?;
    private isOpen?;
    private isHttpOnlyOpen?;
    private poolSlot?;
    private isClosing?;
    private events;
    private readonly enableMitm;
    private readonly closeBrowserOnClose;
    private isolatedMitm?;
    private secretKey;
    private get proxyConnectionInfo();
    constructor(options?: IAgentCreateOptions, pool?: Pool);
    private finishConfiguration;
    open(): Promise<BrowserContext>;
    /**
     * Prepare the agent's network stack for requests sent without a browser (a browserless session): the plugins'
     * onHttpAgentInitialized hooks run as they do when a browser context opens.
     */
    openHttpOnly(): Promise<void>;
    newPage(): Promise<Page>;
    hook(hooks: IHooksProvider): this;
    close(): Promise<void>;
    protected createBrowserContext(browser: Browser): Promise<BrowserContext>;
    private waitForPoolSlot;
    private cleanup;
}

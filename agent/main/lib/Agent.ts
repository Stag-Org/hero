import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import Log from '@stag-org/commons/lib/Logger';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import '@stag-org/commons/lib/SourceMapSupport';
import { RequestSession } from '@stag-org/unblocked-agent-mitm';
import MitmProxy from '@stag-org/unblocked-agent-mitm/lib/MitmProxy';
import { IHooksProvider } from '@stag-org/unblocked-specification/agent/hooks/IHooks';
import IEmulationProfile, {
  IEmulationOptions,
} from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import {
  IUnblockedPluginClass,
  PluginConfigs,
} from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
import { nanoid } from 'nanoid';
import env from '../env';
import ICommandMarker from '../interfaces/ICommandMarker';
import IProxyConnectionOptions from '../interfaces/IProxyConnectionOptions';
import Browser from './Browser';
import BrowserContext from './BrowserContext';
import Page from './Page';
import Plugins from './Plugins';
import Pool from './Pool';

const { log } = Log(module);

export interface IAgentCreateOptions extends Omit<IEmulationProfile, keyof IEmulationOptions> {
  id?: string;
  plugins?: IUnblockedPluginClass[];
  pluginConfigs?: PluginConfigs;
  commandMarker?: ICommandMarker;
}

export default class Agent extends TypedEventEmitter<{ close: void }> {
  public readonly id: string;
  public browserContext: BrowserContext | null = null;
  public readonly pool: Pool;
  public readonly logger: IBoundLog;
  public readonly plugins: Plugins;

  public get emulationProfile(): IEmulationProfile {
    return this.plugins.profile;
  }

  /**
   * The agent's network stack. Its DNS, TCP and TLS settings come from hooks that run when it is created, so it is
   * created on first use (at the latest when the agent opens), after plugins such as Hero's Core plugins are hooked.
   */
  public get mitmRequestSession(): RequestSession {
    if (!this.requestSession) {
      const profile = this.plugins.profile;
      this.requestSession = new RequestSession(
        this.id,
        this.plugins,
        this.logger,
        profile.upstreamProxyUrl,
        profile.upstreamProxyUseLocalDns,
        profile.allowInsecureCertificates,
      );
      // nothing else would stop its process
      if (this.isClosing) this.requestSession.close();
    }
    return this.requestSession;
  }

  public get isIncognito(): boolean {
    return this.plugins.profile.options?.disableIncognito !== true;
  }

  private requestSession?: RequestSession;
  private isOpen?: Resolvable<BrowserContext>;
  private isHttpOnlyOpen?: Promise<void>;
  private poolSlot?: Promise<void>;
  private isClosing?: Resolvable<void>;
  private events = new EventSubscriber();
  private readonly enableMitm: boolean = true;
  private readonly closeBrowserOnClose: boolean = false;
  private isolatedMitm?: MitmProxy;

  // We use secretKey all through Agent components to make sure websites can't test if hero is present.
  // Without this secretKey if would be pretty easy to detect hero.
  private secretKey = nanoid();

  private get proxyConnectionInfo(): IProxyConnectionOptions | null {
    if (!this.enableMitm) {
      if (!this.emulationProfile.upstreamProxyUrl) return null;
      const url = new URL(this.emulationProfile.upstreamProxyUrl);
      return {
        address: `${url.protocol}//${url.host}`,
        username: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
      };
    }
    if (this.isolatedMitm) {
      // don't use password for an isolated mitm proxy
      return { address: `127.0.0.1:${this.isolatedMitm.port}` };
    }
    return { address: null, password: this.mitmRequestSession.proxyPassword };
  }

  constructor(
    private readonly options: IAgentCreateOptions = {},
    pool?: Pool,
  ) {
    super();
    this.id = options.id ?? nanoid();
    if (pool) {
      this.pool = pool;
    } else {
      this.pool = new Pool({ maxConcurrentAgents: 1 });
      this.closeBrowserOnClose = true;
    }

    this.logger =
      options.logger?.createChild(module) ??
      log.createChild(module, {
        sessionId: this.id,
      });

    this.plugins = new Plugins(options, options.plugins, options.pluginConfigs);
    this.enableMitm = !env.disableMitm && !this.plugins.profile.options?.disableMitm;

    this.logger.info('Agent created', {
      id: this.id,
      incognito: this.isIncognito,
      hasHooks: !!this.plugins.hasHooks,
      browserEngine: this.plugins.profile.browserEngine
        ? { fullVersion: this.plugins.profile.browserEngine.fullVersion }
        : 'unassigned',
    });
  }

  private async finishConfiguration(): Promise<void> {
    await this.plugins.waitForConfigured();
    if (this.isClosing) throw new Error('Agent closed');
    // Hooks registered after construction can set the required network route.
    // Apply both fields before the first request, including HTTP-only startup.
    const profile = this.plugins.profile;
    this.mitmRequestSession.upstreamProxyUrl = profile.upstreamProxyUrl;
    this.mitmRequestSession.upstreamProxyUseSystemDns = profile.upstreamProxyUseLocalDns;
  }

  public async open(): Promise<BrowserContext> {
    if (this.isClosing) throw new Error('Agent closed');
    if (this.isOpen) return this.isOpen.promise;
    const isOpen = new Resolvable<BrowserContext>();
    this.isOpen = isOpen;
    try {
      const pool = this.pool;
      await this.waitForPoolSlot();
      await this.finishConfiguration();
      if (!this.options.browserEngine)
        throw new Error('A browserEngine is required to create a new Agent instance.');
      const browser = await pool.getBrowser(
        this.options.browserEngine,
        this.id,
        this.plugins,
        this.plugins.profile.options,
      );
      if (this.isClosing) {
        if (this.closeBrowserOnClose) await browser.close();
        throw new Error('Agent closed');
      }
      this.events.once(browser, 'close', () => this.close());

      if (this.enableMitm) {
        if (browser.supportsBrowserContextProxy && this.isIncognito) {
          const mitmProxy = await pool.createMitmProxy();
          if (this.isClosing) {
            mitmProxy.close();
            throw new Error('Agent closed');
          }
          this.isolatedMitm = mitmProxy;
          // register session will automatically close with the request session
          mitmProxy.registerSession(this.mitmRequestSession, true);
        } else {
          if (!pool.sharedMitmProxy)
            throw new Error('The pool has no shared MITM proxy (call pool.start() first).');
          pool.sharedMitmProxy.registerSession(this.mitmRequestSession, false);
        }
      }

      this.logger.info('Agent Opening in Pool', {
        id: this.id,
        browserId: browser.id,
        mitmEnabled: this.enableMitm,
        usingIsolatedMitm: !!this.isolatedMitm,
        isIncognito: this.isIncognito,
      });

      const context = await this.createBrowserContext(browser);
      isOpen.resolve(context);
      return context;
    } catch (err) {
      await this.close();
      isOpen.reject(err as Error);
      return isOpen.promise;
    }
  }

  /**
   * Prepare the agent's network stack for requests sent without a browser (a browserless session): the plugins'
   * onHttpAgentInitialized hooks run as they do when a browser context opens.
   */
  public async openHttpOnly(): Promise<void> {
    if (this.isClosing) throw new Error('Agent closed');
    if (this.isHttpOnlyOpen) return this.isHttpOnlyOpen;
    // counts against the pool's limit like a browser, without a slot in a browser
    this.isHttpOnlyOpen = (async () => {
      await this.waitForPoolSlot();
      await this.finishConfiguration();
      await this.plugins.onHttpAgentInitialized(this.mitmRequestSession.requestAgent);
      if (this.isClosing) throw new Error('Agent closed');
    })().catch(async error => {
      // Like open(), release the shared pool reservation on failed startup.
      await this.close();
      throw error;
    });
    return this.isHttpOnlyOpen;
  }

  public async newPage(): Promise<Page> {
    const browserContext = this.browserContext ?? (await this.open());
    return browserContext.newPage();
  }

  public hook(hooks: IHooksProvider): this {
    this.plugins.hook(hooks);
    return this;
  }

  public async close(): Promise<void> {
    if (this.isClosing) return this.isClosing;

    const id = this.logger.info('Agent.Closing');
    const isClosing = new Resolvable<void>();
    this.isClosing = isClosing;
    try {
      await this.browserContext?.close();
    } catch (error) {
      this.logger.warn('Agent.CloseBrowserContextError', { error });
    }

    try {
      this.requestSession?.close();
    } catch (error) {
      this.logger.warn('Agent.CloseMitmRequestSessionError', { error });
    }

    try {
      this.isolatedMitm?.close();
    } catch (error) {
      this.logger.warn('Agent.CloseIsolatedError', { error });
    }

    // A standalone agent owns the pool, which in turn owns every browser it launched.
    // Event listeners are not awaited, so join pool shutdown before settling close.
    if (this.closeBrowserOnClose) {
      try {
        await this.pool.close();
      } catch (error) {
        this.logger.warn('Agent.ClosePoolError', { error });
      }
    }

    try {
      this.emit('close');
      this.events.close();
      this.plugins.onClose();
      this.cleanup();
    } catch (error) {
      this.logger.warn('Agent.CloseError', { parentLogId: id, error });
    } finally {
      this.logger.stats('Agent.Closed', { parentLogId: id });
      isClosing.resolve();
    }
    return isClosing.promise;
  }

  protected async createBrowserContext(browser: Browser): Promise<BrowserContext> {
    const browserContext = await browser.newContext({
      logger: this.logger,
      proxy: this.proxyConnectionInfo,
      hooks: this.plugins,
      isIncognito: this.isIncognito,
      commandMarker: this.options.commandMarker,
      secretKey: this.secretKey,
    });
    if (this.isClosing) {
      await browserContext.close();
      throw new Error('Agent closed');
    }
    this.browserContext = browserContext;
    this.events.once(browserContext, 'close', () => this.close());

    if (this.enableMitm) {
      // hook request session to browserContext (this is how RequestSession subscribes to new page creations)
      this.plugins.hook(this.mitmRequestSession);
      const requestSession = this.mitmRequestSession;
      browserContext.resources.connectToMitm(requestSession);
      await this.plugins.onHttpAgentInitialized(requestSession.requestAgent);
    } else {
      await this.plugins.onHttpAgentInitialized(null);
    }

    return browserContext;
  }

  // one slot per agent, whether it opens a browser or only its network stack
  private waitForPoolSlot(): Promise<void> {
    this.poolSlot ??= this.pool.waitForAvailability(this);
    return this.poolSlot;
  }

  private cleanup(): void {
    this.browserContext = null;
    this.isOpen = undefined;
    this.isolatedMitm = undefined;
    this.options.commandMarker = undefined;
  }
}

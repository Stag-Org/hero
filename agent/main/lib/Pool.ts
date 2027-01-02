import Log from '@stag-org/commons/lib/Logger';
import { MitmProxy } from '@stag-org/unblocked-agent-mitm';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import Queue from '@stag-org/commons/lib/Queue';
import ICertificateGenerator, {
  ICertificateStore,
} from '@stag-org/unblocked-agent-mitm/interfaces/ICertificateGenerator';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import IResolvablePromise from '@stag-org/commons/interfaces/IResolvablePromise';
import IBrowserUserConfig from '@stag-org/unblocked-specification/agent/browser/IBrowserUserConfig';
import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import { IHooksProvider } from '@stag-org/unblocked-specification/agent/hooks/IHooks';
import {
  IUnblockedPluginClass,
  PluginConfigs,
} from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import IRegisteredEventListener from '@stag-org/commons/interfaces/IRegisteredEventListener';
import Browser from './Browser';
import Agent, { IAgentCreateOptions } from './Agent';
import env from '../env';

const { log } = Log(module);

interface ICreatePoolOptions {
  maxConcurrentAgents?: number;
  maxConcurrentAgentsPerBrowser?: number;
  certificateStore?: ICertificateStore;
  defaultBrowserEngine?: IBrowserEngine;
  plugins?: IUnblockedPluginClass[];
  pluginConfigs?: PluginConfigs;
  dataDir?: string;
  logger?: IBoundLog;
}

export default class Pool extends TypedEventEmitter<{
  'agent-created': { agent: Agent };
  'browser-launched': { browser: Browser };
  'browser-has-no-open-windows': { browser: Browser };
  'all-browsers-closed': void;
}> {
  public get hasAvailability(): boolean {
    return this.activeAgentsCount < this.maxConcurrentAgents;
  }

  public get activeAgentsCount(): number {
    return this.#activeAgentsCount;
  }

  public maxConcurrentAgents = 10;
  public maxConcurrentAgentsPerBrowser = 10;
  public readonly browsersById = new Map<string, Browser>();
  public readonly agentsById = new Map<string, Agent>();
  public sharedMitmProxy?: MitmProxy;
  public plugins: IUnblockedPluginClass[] = [];
  public pluginConfigs: PluginConfigs = {};

  #activeAgentsCount = 0;
  #waitingForAvailability: {
    agent: Agent;
    promise: IResolvablePromise<void>;
  }[] = [];

  protected logger: IBoundLog;
  private readonly agentsByBrowserId: { [browserId: string]: number } = {};
  private readonly browserIdByAgentId: { [agentId: string]: string } = {};

  private isClosing?: Resolvable<void>;
  private mitmStartPromise?: Promise<MitmProxy>;

  private browserCreationQueue = new Queue(`BROWSER_CREATION_Q`, 1);
  private events = new EventSubscriber();
  private certificateGenerator?: ICertificateGenerator;

  constructor(readonly options: ICreatePoolOptions = {}) {
    super();
    this.maxConcurrentAgents = options.maxConcurrentAgents ?? 10;
    this.maxConcurrentAgentsPerBrowser = options.maxConcurrentAgentsPerBrowser ?? 10;
    this.plugins = options.plugins ?? [];
    this.pluginConfigs = options.pluginConfigs ?? {};
    this.logger = options.logger?.createChild(module) ?? log.createChild(module, {});
  }

  public async start(): Promise<void> {
    const closing = this.isClosing;
    if (closing) {
      await closing;
      if (this.isClosing === closing) {
        this.browserCreationQueue.reset();
        this.isClosing = undefined;
      }
    }
    this.logger.info('Pool.start');
    await this.startSharedMitm();
  }

  public createAgent(options?: IAgentCreateOptions): Agent {
    options ??= {};
    if (this.options.defaultBrowserEngine) {
      options.browserEngine ??= Browser.copyEngine(this.options.defaultBrowserEngine);
    }
    options.plugins ??= [...this.plugins];
    options.pluginConfigs ??= structuredClone(this.pluginConfigs);
    const agent = new Agent(options, this);
    this.agentsById.set(agent.id, agent);
    // also for an agent that never held a slot (browserless, or closed while it waited)
    this.events.once(agent, 'close', () => this.agentsById.delete(agent.id));
    this.emit('agent-created', { agent });
    return agent;
  }

  public async waitForAvailability(agent: Agent): Promise<void> {
    this.logger.info('Pool.waitForAvailability', {
      maxConcurrentAgents: this.maxConcurrentAgents,
      activeAgentsCount: this.activeAgentsCount,
      waitingForAvailability: this.#waitingForAvailability.length,
    });

    if (this.hasAvailability) {
      this.registerActiveAgent(agent);
      return;
    }

    const resolvablePromise = new Resolvable<void>();
    const waiting = { agent, promise: resolvablePromise };
    this.#waitingForAvailability.push(waiting);
    // an agent that closes while it waits gives up its place: admitted later, it would never release the slot
    const closeListener = this.events.once(agent, 'close', () => {
      const index = this.#waitingForAvailability.indexOf(waiting);
      if (index >= 0) this.#waitingForAvailability.splice(index, 1);
      resolvablePromise.reject(
        new CanceledPromiseError('The agent closed while it waited for availability'),
        true,
      );
    });
    try {
      await resolvablePromise.promise;
    } finally {
      this.events.off(closeListener);
    }
  }

  public async createMitmProxy(): Promise<MitmProxy> {
    this.certificateGenerator ??= MitmProxy.createCertificateGenerator(
      this.options.certificateStore,
      this.options.dataDir,
    );
    return await MitmProxy.start(this.certificateGenerator);
  }

  public async getBrowser(
    engine: IBrowserEngine,
    agentId: string,
    hooks: IHooksProvider & { profile?: IEmulationProfile },
    launchArgs?: IBrowserUserConfig,
  ): Promise<Browser> {
    // Capture the actual owner before queueing. Manual callers may supply an id
    // without registering an Agent, and ids can be reused after a close.
    const owner = this.agentsById.get(agentId);
    const checkOwner = () => {
      if (owner && this.agentsById.get(agentId) !== owner)
        throw new CanceledPromiseError('Agent closed while waiting for a browser');
    };
    return await this.browserCreationQueue.run(async () => {
      checkOwner();
      if (this.isClosing) throw new CanceledPromiseError('Browser pool shutting down');
      launchArgs ??= {};
      const directProxy =
        (env.disableMitm || launchArgs.disableMitm) && launchArgs.disableIncognito
          ? hooks.profile?.upstreamProxyUrl
          : undefined;
      // A default context has no createBrowserContext call to apply its route.
      // Keep credentials out of process arguments and leave the shared engine untouched.
      if (directProxy) {
        const url = new URL(directProxy);
        if (!['http:', 'https:', 'socks4:', 'socks5:'].includes(url.protocol) || !url.hostname)
          throw new Error('Unsupported default context proxy');
        engine = Browser.copyEngine(engine);
        engine.launchArguments = engine.launchArguments.filter(
          arg => !arg.startsWith('--proxy-server='),
        );
        engine.launchArguments.push(`--proxy-server=${url.protocol}//${url.host}`);
      }
      const needsBrowserLevelProxy =
        !directProxy && (launchArgs.disableMitm !== true || !!hooks.profile?.upstreamProxyUrl);
      if (!this.sharedMitmProxy && needsBrowserLevelProxy) await this.start();

      if (this.isClosing) throw new CanceledPromiseError('Browser pool shutting down');
      if (needsBrowserLevelProxy) {
        launchArgs.proxyPort ??= this.sharedMitmProxy?.port;
      }
      checkOwner();
      const browser = new Browser(engine, hooks, launchArgs);
      await browser.configuration;
      if (this.isClosing) throw new CanceledPromiseError('Browser pool shutting down');

      for (const existingBrowser of this.browsersById.values()) {
        const agents = this.agentsByBrowserId[existingBrowser.id] ?? 0;
        if (
          existingBrowser.canReuse &&
          agents < this.maxConcurrentAgentsPerBrowser &&
          // a browser another CDP client may drive belongs to one session (#55)
          !existingBrowser.allowExternalDriver &&
          // The singleton default context must have one owner for its entire lifetime.
          !existingBrowser.usesDefaultContext &&
          !browser.usesDefaultContext &&
          !browser.allowExternalDriver &&
          // compare with the new browser's flags, which plugins have filled in (onNewBrowser)
          existingBrowser.isEqualEngine(browser.engine) &&
          // a headed browser on the real display and one on Hero's virtual display have the same flags
          !!existingBrowser.engine.isVirtualDisplay === !!browser.engine.isVirtualDisplay &&
          // extensions run in every context of a browser
          existingBrowser.extensionsKey === browser.extensionsKey
        ) {
          this.agentsByBrowserId[existingBrowser.id] ??= 0;
          this.agentsByBrowserId[existingBrowser.id] += 1;
          this.browserIdByAgentId[agentId] = existingBrowser.id;
          return existingBrowser;
        }
      }

      this.agentsByBrowserId[browser.id] ??= 0;
      this.agentsByBrowserId[browser.id] += 1;
      this.browserIdByAgentId[agentId] = browser.id;
      // ensure enough listeners is possible
      browser.setMaxListeners(this.maxConcurrentAgents * 5);
      this.browsersById.set(browser.id, browser);

      const contextEvent = this.events.on(
        browser,
        'new-context',
        this.watchForContextPagesClosed.bind(this),
      );
      const sessionEvent = this.events.on(browser, 'new-session', this.onSession.bind(this));
      const closeEvent = this.events.once(browser, 'close', () =>
        this.onBrowserClosed(browser.id, contextEvent, sessionEvent),
      );

      try {
        await browser.launch();
        checkOwner();
        if (this.isClosing) throw new CanceledPromiseError('Browser pool shutting down');
      } catch (error) {
        this.browsersById.delete(browser.id);
        delete this.agentsByBrowserId[browser.id];
        delete this.browserIdByAgentId[agentId];
        await browser.close().catch(() => null);
        this.events.off(contextEvent, sessionEvent, closeEvent);
        throw error;
      }
      this.emit('browser-launched', { browser });

      return browser;
    });
  }

  public async close(): Promise<void> {
    if (this.isClosing) return this.isClosing.promise;
    this.isClosing = new Resolvable<void>();
    try {
      const logId = log.stats('Pool.Closing', {
        sessionId: null,
        browsers: this.browsersById.size,
      });
      for (const { promise } of this.#waitingForAvailability) {
        promise.reject(new CanceledPromiseError('Agent pool shutting down'), true);
      }
      this.#waitingForAvailability.length = 0;
      this.browserCreationQueue.stop(new CanceledPromiseError('Browser pool shutting down'));

      const closePromises: Promise<Error | void>[] = [];

      for (const agent of this.agentsById.values()) {
        closePromises.push(agent.close().catch(err => err));
      }
      for (const browser of this.browsersById.values()) {
        closePromises.push(browser.close().catch(err => err));
      }
      this.browsersById.clear();

      if (this.mitmStartPromise) {
        if (!this.sharedMitmProxy)
          closePromises.push(this.mitmStartPromise.then(x => x.close()).catch(err => err));
        this.mitmStartPromise = undefined;
      }

      if (this.sharedMitmProxy) {
        this.sharedMitmProxy.close();
        this.sharedMitmProxy = undefined;
      }

      if (this.certificateGenerator) {
        this.certificateGenerator.close();
        this.certificateGenerator = undefined;
      }

      try {
        const errors = await Promise.all(closePromises);
        this.events.close();
        log.stats('Pool.Closed', {
          parentLogId: logId,
          sessionId: null,
          errors: errors.filter(Boolean),
        });
      } catch (error) {
        log.error('Error in Pool.Close', { parentLogId: logId, sessionId: null, error });
      }
    } finally {
      this.isClosing.resolve();
    }
  }

  protected registerActiveAgent(agent: Agent): void {
    this.#activeAgentsCount += 1;
    try {
      this.events.once(agent, 'close', this.onAgentClosed.bind(this, agent.id));
    } catch (err) {
      this.#activeAgentsCount -= 1;

      throw err;
    }
  }

  private onSession(args: { session: IDevtoolsSession }): void {
    args?.session?.setMaxListeners(this.maxConcurrentAgentsPerBrowser + 1);
  }

  private onAgentClosed(closedAgentId: string): void {
    this.#activeAgentsCount -= 1;
    const browserId = this.browserIdByAgentId[closedAgentId];
    if (this.agentsByBrowserId[browserId]) {
      this.agentsByBrowserId[browserId] -= 1;
      if (this.agentsByBrowserId[browserId] === 0) {
        delete this.agentsByBrowserId[browserId];
        const browser = this.browsersById.get(browserId);
        // These browsers are excluded from reuse, even when idle.
        if (
          !this.isClosing &&
          browser &&
          (browser.usesDefaultContext || browser.allowExternalDriver)
        ) {
          void browser
            .close()
            .catch(error => this.logger.warn('Pool.CloseDedicatedBrowserError', { error }));
        }
      }
      delete this.browserIdByAgentId[closedAgentId];
    }

    this.logger.info('Pool.ReleasingAgent', {
      maxConcurrentAgents: this.maxConcurrentAgents,
      activeAgentsCount: this.activeAgentsCount,
      waitingForAvailability: this.#waitingForAvailability.length,
    });
    if (!this.#waitingForAvailability.length || !this.hasAvailability) {
      return;
    }

    while (this.#waitingForAvailability.length && this.hasAvailability) {
      const next = this.#waitingForAvailability.shift();
      if (!next) break;
      const { agent, promise } = next;

      this.registerActiveAgent(agent);
      promise.resolve();
    }
  }

  private async startSharedMitm(): Promise<void> {
    if (this.sharedMitmProxy || env.disableMitm === true) return;
    if (this.mitmStartPromise) {
      await this.mitmStartPromise;
    } else {
      this.mitmStartPromise = this.createMitmProxy();
      this.certificateGenerator ??= MitmProxy.createCertificateGenerator(
        this.options.certificateStore,
        this.options.dataDir,
      );
      const pending = this.mitmStartPromise;
      try {
        const proxy = await pending;
        if (this.isClosing || pending !== this.mitmStartPromise)
          throw new CanceledPromiseError('Browser pool shutting down');
        this.sharedMitmProxy = proxy;
      } catch (error) {
        if (this.mitmStartPromise === pending) this.mitmStartPromise = undefined;
        throw error;
      }
    }
  }

  private async onBrowserClosed(
    browserId: string,
    ...listeners: IRegisteredEventListener[]
  ): Promise<void> {
    if (this.isClosing) return;
    for (const agent of this.agentsById.values()) {
      if (agent.browserContext?.browserId === browserId) await agent.close();
    }

    this.events.off(...listeners);
    this.logger.info('Browser.closed', {
      engine: this.browsersById.get(browserId)?.engine,
      browserId,
    });
    this.browsersById.delete(browserId);
    if (this.browsersById.size === 0) {
      this.emit('all-browsers-closed');
    }
  }

  private watchForContextPagesClosed(event: Browser['EventTypes']['new-context']): void {
    const browserContext = event.context;

    const registeredEvent = this.events.on(
      browserContext,
      'all-pages-closed',
      this.checkForInactiveBrowserEngine.bind(this, browserContext.browser.id),
    );
    this.events.once(browserContext, 'close', () => this.events.off(registeredEvent));
  }

  private checkForInactiveBrowserEngine(browserId: string): void {
    let hasWindows = false;
    for (const agent of this.agentsById.values()) {
      if (agent.browserContext?.browserId === browserId) {
        hasWindows = agent.browserContext.pagesById.size > 0;
        if (hasWindows) break;
      }
    }

    this.logger.info('Browser.allPagesClosed', {
      browserId,
      engineHasOtherOpenPages: hasWindows,
    });
    if (hasWindows) return;

    const browser = this.browsersById.get(browserId);
    if (browser) {
      this.emit('browser-has-no-open-windows', { browser });
    }
  }
}

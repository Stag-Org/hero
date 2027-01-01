import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import Log, { hasBeenLoggedSymbol } from '@stag-org/commons/lib/Logger';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import ShutdownHandler from '@stag-org/commons/lib/ShutdownHandler';
import { bindFunctions } from '@stag-org/commons/lib/utils';
import DefaultBrowserEmulator from '@stag-org/default-browser-emulator';
import DefaultHumanEmulator from '@stag-org/default-human-emulator';
import AdBlockerCorePlugin from '@stag-org/ad-blocker-plugin';
import ICoreConfigureOptions from '@stag-org/hero-interfaces/ICoreConfigureOptions';
import { ICorePluginClass } from '@stag-org/hero-interfaces/ICorePlugin';
import { IPluginClass } from '@stag-org/hero-interfaces/IPlugin';
import { PluginTypes } from '@stag-org/hero-interfaces/IPluginTypes';
import extractPlugins from '@stag-org/hero-plugin-utils/lib/utils/extractPlugins';
import requirePlugins from '@stag-org/hero-plugin-utils/lib/utils/requirePlugins';
import ITransport from '@stag-org/net/interfaces/ITransport';
import EmittingTransportToClient from '@stag-org/net/lib/EmittingTransportToClient';
import BrowserContext from '@stag-org/unblocked-agent/lib/BrowserContext';
import Pool from '@stag-org/unblocked-agent/lib/Pool';
import { LocationTrigger } from '@stag-org/unblocked-specification/agent/browser/Location';
import { IUnblockedPluginClass } from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
import * as Fs from 'fs';
import * as Path from 'path';
import ConnectionToHeroClient, {
  IConnectionToHeroClientOptions,
} from './connections/ConnectionToHeroClient';
import DefaultSessionRegistry from './dbs/DefaultSessionRegistry';
import NetworkDb from './dbs/NetworkDb';
import Env from './env';
import ISessionRegistry from './interfaces/ISessionRegistry';
import Session from './lib/Session';
import Tab from './lib/Tab';
import CoreServer, { ICoreServerOptions } from './lib/CoreServer';

const { log } = Log(module);

export { Tab, Session, LocationTrigger, CoreServer, ICoreServerOptions };

export type THeroCoreEvents = Pick<
  Pool['EventTypes'],
  'browser-has-no-open-windows' | 'browser-launched' | 'all-browsers-closed'
>;

import { IChallengeDetector } from '@stag-org/unblocked-specification/agent/browser/IChallenge';
import CloudflareChallengeDetector from './lib/challenges/CloudflareChallengeDetector';
import { IChallengeHandler } from './lib/challenges/TabChallenges';

export default class HeroCore extends TypedEventEmitter<THeroCoreEvents & { close: void }> {
  // The allow* switches below start from their ULX_ALLOW_* environment variables (see core/env.ts), read when this
  // module loads. A value set in code wins.

  /**
   * Lets a client ask Core to load (require) plugins by module name or path. Off by default: Core only loads
   * plugins registered on it with HeroCore.use(). Turn it on only when every client that connects to Core is trusted
   * to run code on the machine running Core.
   */
  public static allowDynamicPluginLoading = Env.allowDynamicPluginLoading ?? false;
  /**
   * A session's sessionDbDirectory must be inside Core's dataDir unless this is true.
   * Turn it on only when every client that connects to Core is trusted with the file system of the machine running Core.
   */
  public static allowSessionDbDirectoryOutsideDataDir =
    Env.allowSessionDbDirectoryOutsideDataDir ?? false;
  /**
   * The unpacked Chrome extensions a session loads (its `extensions` option) must be inside Core's dataDir unless this
   * is true. An extension runs code in the browser, so turn it on only when every client that connects to Core is
   * trusted with the file system of the machine running Core.
   */
  public static allowExtensionsOutsideDataDir = Env.allowExtensionsOutsideDataDir ?? false;
  /**
   * A connection can only drive the sessions it created, and resume or read another session only with that
   * session's sessionToken, unless this is true. Turn it on only when every client that connects to Core is trusted
   * with every session.
   */
  public static allowSessionAccessFromAnyConnection =
    Env.allowSessionAccessFromAnyConnection ?? false;
  /**
   * A client cannot choose how Core launches Chrome (the browserEngine, its executablePath and launchArguments,
   * proxyPort, noChromeSandbox, useRemoteDebuggingPort and allowExternalDriver) unless this is true. Turn it on only
   * when every client that connects to Core is trusted to run programs on the machine running Core.
   */
  public static allowClientLaunchOptions = Env.allowClientLaunchOptions ?? false;
  /**
   * A tab opens only http, https, data and about:blank urls unless this is true. Turn it on only when every client
   * that connects to Core is trusted to read the files of the machine running Core.
   */
  public static allowAnyNavigationScheme = Env.allowAnyNavigationScheme ?? false;
  /** Core plugins every session gets. The ad blocker only activates for a session that sets `blockAds`. */
  public static defaultCorePluginsById: { [id: string]: ICorePluginClass } = {
    [AdBlockerCorePlugin.id]: AdBlockerCorePlugin,
  };
  public static events = new TypedEventEmitter<THeroCoreEvents>();
  public static defaultUnblockedPlugins: IUnblockedPluginClass[] = [
    DefaultBrowserEmulator,
    DefaultHumanEmulator,
  ];

  public static onShutdown: () => void;

  /**
   * Recognise challenge pages (interstitials and widgets). Add your own detectors to this list. See
   * docs/advanced-concepts/challenges.md.
   */
  public static challengeDetectors: IChallengeDetector[] = [new CloudflareChallengeDetector()];

  /**
   * Hand a challenge to your own code (eg, an outside solving service) when a tab waits for it. Return an outcome
   * to end Hero's handling, or nothing to let Hero wait it out (and click a widget's checkbox once).
   */
  public static onChallenge?: IChallengeHandler;

  public static dataDir = Env.dataDir;
  public static instances: HeroCore[] = [];
  private static didRegisterSignals: boolean;
  private static isShutdownRegistered = false;
  private static idCounter = 0;
  private static isShuttingDown: Promise<any> | null = null;

  public get defaultUnblockedPlugins(): IUnblockedPluginClass[] {
    // bindFunctions reads this getter in the constructor, before the pool exists
    return this.pool?.plugins ?? [];
  }

  public set defaultUnblockedPlugins(value) {
    this.pool.plugins = value;
  }

  public get dataDir(): string {
    // the constructor always sets it
    return this.options.dataDir!;
  }

  public sessionRegistry: ISessionRegistry;
  public readonly connections = new Set<ConnectionToHeroClient>();

  public corePluginsById: { [id: string]: ICorePluginClass } = {};

  public readonly pool: Pool;
  public id: number;

  public isClosing: Promise<void> | null = null;
  public clearIdleConnectionsAfterMillis = -1;

  private isStarting: Promise<void> | null = null;

  private networkDb: NetworkDb;
  private utilityBrowserContext: Promise<BrowserContext> | null = null;

  constructor(readonly options: ICoreConfigureOptions = {}) {
    super();
    bindFunctions(this);
    this.id = HeroCore.idCounter++;

    const dataDir = options.dataDir ?? HeroCore.dataDir;
    if (!dataDir)
      throw new Error('Hero Core needs a dataDir: set options.dataDir or ULX_DATA_DIR.');
    options.dataDir = Path.isAbsolute(dataDir) ? dataDir : Path.join(process.cwd(), dataDir);

    options.disableSessionPersistence ??= Env.disableSessionPersistence;

    try {
      Fs.mkdirSync(`${options.dataDir}`, { recursive: true });
    } catch {}

    this.sessionRegistry =
      options.sessionRegistry ??
      new DefaultSessionRegistry(Path.join(this.dataDir, 'hero-sessions'));
    this.networkDb = new NetworkDb(this.dataDir);
    try {
      this.corePluginsById = { ...(HeroCore.defaultCorePluginsById ?? {}) };
      this.pool = new Pool({
        certificateStore: this.networkDb.certificates,
        dataDir: this.dataDir,
        logger: log.createChild(module),
        maxConcurrentAgents: options.maxConcurrentClientCount,
        maxConcurrentAgentsPerBrowser: options.maxConcurrentClientsPerBrowser,
        plugins: options.defaultUnblockedPlugins ?? HeroCore.defaultUnblockedPlugins,
      });
      this.setMaxListeners(this.pool.maxConcurrentAgents + 2);

      this.pool.addEventEmitter(this, [
        'all-browsers-closed',
        'browser-has-no-open-windows',
        'browser-launched',
      ]);
      this.pool.addEventEmitter(HeroCore.events, [
        'all-browsers-closed',
        'browser-has-no-open-windows',
        'browser-launched',
      ]);
    } catch (error) {
      this.networkDb.close();
      throw error;
    }
    HeroCore.instances.push(this);
  }

  /**
   * Adds a client's connection. Pass `{ trusted: true }` only for a connection the program that runs Core makes to
   * itself, such as a TransportBridge to a Hero in the same process. CoreServer never sets it.
   */
  public addConnection(
    transportToClient?: ITransport,
    options?: IConnectionToHeroClientOptions,
  ): ConnectionToHeroClient {
    if (this.isClosing) throw new Error('Cannot add a connection to a closed Core');
    transportToClient ??= new EmittingTransportToClient();
    const connection = new ConnectionToHeroClient(transportToClient, this, options);
    connection.once('disconnected', () => this.connections.delete(connection));
    this.connections.add(connection);
    return connection;
  }

  /**
   * Resolves a client-provided sessionDbDirectory against Core's dataDir. Throws if it is outside the dataDir,
   * unless HeroCore.allowSessionDbDirectoryOutsideDataDir is true.
   */
  public resolveSessionDbDirectory(sessionDbDirectory: string): string {
    return this.resolveInsideDataDir(
      sessionDbDirectory,
      'sessionDbDirectory',
      'allowSessionDbDirectoryOutsideDataDir',
    );
  }

  /**
   * Resolves the folders of a session's unpacked Chrome extensions against Core's dataDir and checks that each has
   * a manifest.json. Throws if a folder is outside the dataDir, unless HeroCore.allowExtensionsOutsideDataDir is true.
   */
  public resolveExtensionPaths(extensions: string[]): string[] {
    if (!Array.isArray(extensions) || extensions.some(x => typeof x !== 'string' || !x)) {
      throw new Error('The extensions option must be a list of folder paths.');
    }
    const resolved = new Set<string>();
    for (const extension of extensions) {
      const path = this.resolveInsideDataDir(
        extension,
        'extension folder',
        'allowExtensionsOutsideDataDir',
      );
      if (!Fs.existsSync(Path.join(path, 'manifest.json'))) {
        throw new Error(
          `The extension folder (${extension}) has no manifest.json. Hero loads unpacked extensions: give the folder that holds manifest.json.`,
        );
      }
      resolved.add(Fs.realpathSync(path));
    }
    return [...resolved];
  }

  public getUtilityContext(): Promise<BrowserContext> {
    if (this.utilityBrowserContext) return this.utilityBrowserContext;

    const pending = this.pool
      .getBrowser(
        DefaultBrowserEmulator.default(),
        `utility-${this.id}`,
        {},
        {
          showChrome: false,
          displayMode: 'headless',
        },
      )
      .then(browser => browser.newContext({ logger: log as IBoundLog, isIncognito: true }));

    this.utilityBrowserContext = pending;
    void pending.catch(() => {
      if (this.utilityBrowserContext === pending) this.utilityBrowserContext = null;
    });
    return pending;
  }

  public async start(): Promise<void> {
    if (this.isClosing) throw new Error('Cannot start a closed Core');
    if (this.isStarting) return this.isStarting;

    HeroCore.registerSignals(this.options.shouldShutdownOnSignals);
    const startLogId = log.info('Core.start', {
      options: this.options,
      sessionId: null,
    });
    this.isStarting = this.pool.start();
    await this.isStarting;

    log.info('Core started', {
      sessionId: null,
      parentLogId: startLogId,
      dataDir: this.dataDir,
    });
  }

  public async close(): Promise<void> {
    if (this.isClosing) return this.isClosing;

    const isClosing = new Resolvable<void>();
    this.isClosing = isClosing.promise;

    this.isStarting = null;
    const idx = HeroCore.instances.indexOf(this);
    if (idx >= 0) HeroCore.instances.splice(idx, 1);
    const logid = log.info('Core.shutdown');
    let shutDownErrors: (Error | null)[] = [];
    try {
      shutDownErrors = await Promise.all([
        ...[...this.connections].map(x => x.disconnect().catch(err => err)),
        this.utilityBrowserContext?.then(x => x.close()).catch(err => err),
      ]);
      shutDownErrors.push(...(await Session.closeForCore(this)));
      await this.pool?.close().catch(err => shutDownErrors.push(err));
      shutDownErrors = shutDownErrors.filter(Boolean);

      this.utilityBrowserContext = null;
      this.networkDb?.close();
      await this.sessionRegistry?.shutdown().catch(err => {
        if (err) shutDownErrors.push(err);
      });

      isClosing.resolve();
    } catch (error) {
      isClosing.reject(error as Error);
    } finally {
      this.emit('close');
      log.info('Core.shutdownComplete', {
        parentLogId: logid,
        sessionId: null,
        errors: shutDownErrors.length ? shutDownErrors : undefined,
      });
    }
    return isClosing.promise;
  }

  public use(PluginObject: string | ICorePluginClass | { [name: string]: IPluginClass }): void {
    let Plugins: IPluginClass[];
    if (typeof PluginObject === 'string') {
      Plugins = requirePlugins(PluginObject as string);
    } else {
      Plugins = extractPlugins(PluginObject as any);
    }

    for (const Plugin of Plugins) {
      if (Plugin.type === PluginTypes.CorePlugin) {
        this.corePluginsById[Plugin.id] = Plugin;
      }
    }
  }

  private resolveInsideDataDir(
    path: string,
    name: string,
    allowFlag: 'allowSessionDbDirectoryOutsideDataDir' | 'allowExtensionsOutsideDataDir',
  ): string {
    const envName =
      allowFlag === 'allowExtensionsOutsideDataDir'
        ? 'ULX_ALLOW_EXTENSIONS_OUTSIDE_DATA_DIR'
        : 'ULX_ALLOW_SESSION_DB_DIRECTORY_OUTSIDE_DATA_DIR';
    const dataDir = Path.resolve(this.dataDir);
    const resolved = Path.resolve(dataDir, path);
    if (HeroCore[allowFlag]) return resolved;

    // compare real paths too, so a symlink inside the dataDir can't point outside. A path that doesn't exist yet (a
    // new sessionDbDirectory) is checked through its closest existing parent.
    const checks = [
      [dataDir, resolved],
      [realpathOfClosestExisting(dataDir), realpathOfClosestExisting(resolved)],
    ];
    for (const [dir, target] of checks) {
      const relative = Path.relative(dir, target);
      const isInside =
        relative === '' || (relative.split(Path.sep)[0] !== '..' && !Path.isAbsolute(relative));
      if (!isInside) {
        throw new Error(
          `The ${name} (${path}) must be inside Core's data directory (${dataDir}). An operator can allow other directories with HeroCore.${allowFlag} = true or ${envName}=true.`,
        );
      }
    }
    return resolved;
  }

  public static async start(options: ICoreConfigureOptions = {}): Promise<HeroCore> {
    // this method only creates a single core. To create multiple, you can create them individually, but you usually want a single core
    const core = this.instances[0] ?? new HeroCore(options);
    try {
      await core.start();
    } catch (error) {
      await core.close().catch(() => null);
      throw error;
    }
    return core;
  }

  public static addConnection(
    transportToClient?: ITransport,
    options?: IConnectionToHeroClientOptions,
  ): ConnectionToHeroClient {
    if (!this.instances.length) {
      new HeroCore();
    }
    return this.instances[0].addConnection(transportToClient, options);
  }

  public static async shutdown(): Promise<any> {
    if (this.isShuttingDown) return this.isShuttingDown;
    ShutdownHandler.unregister(this.shutdown);
    this.isShutdownRegistered = false;
    // close() removes each instance from the list: iterate a copy
    this.isShuttingDown = Promise.allSettled([...this.instances].map(x => x.close()));
    try {
      await this.isShuttingDown;
    } finally {
      // shared only while in progress, so a Core started later can be shut down too
      this.isShuttingDown = null;
    }
    if (this.onShutdown) this.onShutdown();
  }

  public static use(
    PluginObject: string | ICorePluginClass | { [name: string]: IPluginClass },
  ): void {
    let Plugins: IPluginClass[];
    if (typeof PluginObject === 'string') {
      Plugins = requirePlugins(PluginObject as string);
    } else {
      Plugins = extractPlugins(PluginObject as any);
    }

    for (const Plugin of Plugins) {
      if (Plugin.type === PluginTypes.CorePlugin) {
        this.defaultCorePluginsById[Plugin.id] = Plugin;
      }
    }
  }

  private static registerSignals(shouldShutdownOnSignals = true): void {
    if (!this.isShutdownRegistered) ShutdownHandler.disableSignals = !shouldShutdownOnSignals;
    if (this.didRegisterSignals) {
      // shutdown() unregisters its callback: register it again for a Core that starts after a shutdown
      if (!this.isShutdownRegistered) ShutdownHandler.register(this.shutdown);
      this.isShutdownRegistered = true;
      return;
    }
    this.didRegisterSignals = true;
    this.isShutdownRegistered = true;
    this.shutdown = this.shutdown.bind(this);
    ShutdownHandler.register(this.shutdown);

    if (process.env.NODE_ENV !== 'test') {
      process.on('uncaughtExceptionMonitor', (error: Error, origin) => {
        if (!error || (error as unknown as Record<symbol, boolean>)[hasBeenLoggedSymbol]) return;
        log.error('UnhandledError(fatal)', { error, origin, sessionId: null });
      });
      process.on('unhandledRejection', (error: Error) => {
        if (!error || (error as unknown as Record<symbol, boolean>)[hasBeenLoggedSymbol]) return;
        log.error('UnhandledRejection', { error, sessionId: null });
      });
    }
  }
}

/** The real path of a path that may not exist yet: the real path of its closest existing parent, plus the rest. */
function realpathOfClosestExisting(path: string): string {
  let existing = path;
  // lstat, so a symlink that points nowhere is not skipped: realpath then throws
  while (!Fs.lstatSync(existing, { throwIfNoEntry: false })) {
    const parent = Path.dirname(existing);
    if (parent === existing) return path;
    existing = parent;
  }
  return Path.join(Fs.realpathSync(existing), Path.relative(existing, path));
}

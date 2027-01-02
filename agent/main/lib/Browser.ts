import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import Log from '@stag-org/commons/lib/Logger';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import IBrowser, { IBrowserEvents } from '@stag-org/unblocked-specification/agent/browser/IBrowser';
import IBrowserEngine from '@stag-org/unblocked-specification/agent/browser/IBrowserEngine';
import IBrowserUserConfig from '@stag-org/unblocked-specification/agent/browser/IBrowserUserConfig';
import { IBrowserContextHooks } from '@stag-org/unblocked-specification/agent/hooks/IBrowserHooks';
import {
  IBrowserHooks,
  IHooksProvider,
} from '@stag-org/unblocked-specification/agent/hooks/IHooks';
import Protocol from 'devtools-protocol';
import { nanoid } from 'nanoid';
import * as os from 'os';
import * as Path from 'path';
import env from '../env';
import BrowserLaunchError from '../errors/BrowserLaunchError';
import IConnectionTransport from '../interfaces/IConnectionTransport';
import BrowserContext, { IBrowserContextCreateOptions } from './BrowserContext';
import BrowserProcess from './BrowserProcess';
import ChromeEngine from './ChromeEngine';
import { Connection } from './Connection';
import DevtoolsPreferences from './DevtoolsPreferences';
import DevtoolsSession from './DevtoolsSession';
import { prepareMacChromeBundle } from './MacChromeBundle';
import VirtualDisplay, { displayModes } from './VirtualDisplay';
import Page, { IPageCreateOptions } from './Page';
import GetVersionResponse = Protocol.Browser.GetVersionResponse;
import TargetInfo = Protocol.Target.TargetInfo;

const { log } = Log(module);

const instanceId = nanoid(5);
// Reusing an engine should reuse configuration, never another live browser's temporary profile.
const generatedProfiles = new WeakMap<IBrowserEngine, string>();

let browserIdCounter = 0;

export default class Browser extends TypedEventEmitter<IBrowserEvents> implements IBrowser {
  // the first Chrome whose Extensions.loadUnpacked takes enableInIncognito
  public static readonly minExtensionsMajorVersion = 146;

  public static copyEngine(engine: IBrowserEngine): IBrowserEngine {
    const generated = generatedProfiles.get(engine);
    const copy: IBrowserEngine = Object.assign(
      Object.create(Object.getPrototypeOf(engine)),
      engine,
    );
    copy.launchArguments = engine.launchArguments.filter(
      arg => !generated || arg !== '--user-data-dir=' + generated,
    );
    if (generated && copy.userDataDir === generated) copy.userDataDir = undefined;
    if (engine.env) copy.env = { ...engine.env };
    // A custom validator may refer to private class fields that a shallow copy cannot carry.
    if (
      engine.verifyLaunchable &&
      engine.verifyLaunchable !== ChromeEngine.prototype.verifyLaunchable
    )
      copy.verifyLaunchable = engine.verifyLaunchable.bind(engine);
    return copy;
  }
  // set by launch(); a browser is used only after launch() resolves
  public devtoolsSession!: DevtoolsSession;
  public readonly id: string;
  public readonly engine: IBrowserEngine;
  // the default (non-incognito) context is stored under undefined
  public readonly browserContextsById = new Map<string | undefined, BrowserContext>();
  public hooks: IBrowserHooks = {};
  public readonly configuration: Promise<void>;
  public get name(): string {
    if (!this.version) return 'Unlaunched';
    return this.version.product.split('/').shift() ?? 'Unknown';
  }

  public get fullVersion(): string {
    if (!this.version) return 'Unlaunched';
    return this.version.product.split('/').pop() ?? 'Unknown';
  }

  public get majorVersion(): number {
    if (!this.version) return -1;
    return this.fullVersion.split('.').map(Number).shift() ?? -1;
  }

  public get supportsBrowserContextProxy(): boolean {
    return this.majorVersion >= 85;
  }

  /** Unpacked extensions this browser loads at launch (absolute paths), and the ids Chrome gave them. */
  public readonly extensions: string[] = [];
  public readonly extensionIdsByPath: Record<string, string> = {};

  /** Equal for browsers that load the same extensions: only those may share a browser. */
  public get extensionsKey(): string {
    return [...this.extensions].sort().join('\n');
  }

  /**
   * The browser-level DevTools WebSocket URL, when Chrome was started with a debugging port
   * (useRemoteDebuggingPort or allowExternalDriver). Chrome binds that port to 127.0.0.1.
   */
  public get remoteDebuggingUrl(): Promise<string> | undefined {
    return this.process?.debuggingUrl;
  }

  public launchPromise = new Resolvable<void | Error>();
  // what Chrome renders with, read after launch: eg "ANGLE (Google, Vulkan 1.3.0 (SwiftShader ...))"
  public rendering?: { renderer: string; isSoftware: boolean };
  public isLaunchStarted = false;
  /**
   * Another CDP client may drive this browser (#55): it is never shared with another session.
   */
  public readonly allowExternalDriver: boolean = false;
  private isShuttingDown?: Promise<Error | void>;
  public readonly usesDefaultContext: boolean;
  private temporaryProfile?: string;
  private hasShutDown = false;
  private virtualDisplay?: VirtualDisplay;
  private virtualDisplayRelease?: Promise<void>;

  private connection?: Connection;
  private process?: BrowserProcess;

  private version?: GetVersionResponse;
  private preferencesInterceptor?: DevtoolsPreferences;

  private connectOnlyToPageTargets?: Map<
    string,
    { options: IPageCreateOptions; hooks?: IBrowserContextHooks }
  >;

  private get defaultBrowserContext(): BrowserContext | undefined {
    return this.browserContextsById.get(undefined);
  }

  constructor(
    engine: IBrowserEngine,
    hooks?: IHooksProvider,
    browserUserConfig?: IBrowserUserConfig,
    private debugLog = false,
  ) {
    super();
    this.engine = Browser.copyEngine(engine);
    this.id = String((browserIdCounter += 1));
    browserUserConfig ??= {};
    this.usesDefaultContext = browserUserConfig.disableIncognito === true;
    browserUserConfig.disableGpu ??= env.disableGpu;
    browserUserConfig.noChromeSandbox ??= env.noChromeSandbox;
    browserUserConfig.useRemoteDebuggingPort ??= env.useRemoteDebuggingPort;
    if (browserUserConfig.allowExternalDriver) {
      browserUserConfig.useRemoteDebuggingPort = true;
      this.allowExternalDriver = true;
    }
    // an explicit showChrome or displayMode wins over the environment's ULX_DISPLAY_MODE
    if (browserUserConfig.showChrome === undefined) {
      browserUserConfig.displayMode ??= env.displayMode;
    }
    browserUserConfig.showChrome ??= env.showChrome;
    this.extensions.push(...new Set(browserUserConfig.extensions ?? []));

    this.applyDefaultLaunchArgs(browserUserConfig);
    this.setUserDataDir();

    if (hooks) this.hooks = hooks;
    // Call synchronously for existing hooks, but keep their returned promise for
    // pool matching and direct launches. Construction can precede launch by a turn.
    this.configuration = Promise.resolve(hooks?.onNewBrowser?.(this, browserUserConfig));
    void this.configuration.catch(() => null);
  }

  public async connect(transport: IConnectionTransport): Promise<Browser> {
    if (this.isShuttingDown) throw new CanceledPromiseError('This Browser has been shut down');
    if (this.isLaunchStarted) {
      await this.launchPromise.promise;
      return this;
    }
    this.isLaunchStarted = true;
    try {
      this.connection = new Connection(transport);
      await this.configuration;
      this.devtoolsSession = this.connection.rootSession;
      this.bindDevtoolsEvents();
      this.version = await this.devtoolsSession.send('Browser.getVersion');
      this.connection.once('disconnected', this.notifyClosed.bind(this));
      this.launchPromise.resolve();
      return this;
    } catch (error) {
      this.launchPromise.reject(error as Error, true);
      await this.close();
      throw error;
    }
  }

  public async launch(): Promise<Browser> {
    if (this.isShuttingDown) throw new CanceledPromiseError('This Browser has been shut down');
    if (this.isLaunchStarted) {
      await this.launchPromise.promise;
      return this;
    }

    const parentLogId = log.info('Browser.Launching', {
      sessionId: null,
      name: this.engine.name,
      fullVersion: this.engine.fullVersion,
    });

    let processEnv: NodeJS.ProcessEnv | undefined;
    try {
      this.isLaunchStarted = true;
      await this.configuration;
      if (this.isShuttingDown)
        throw new CanceledPromiseError('Browser closed during configuration');
      await this.engine.verifyLaunchable?.();
      await prepareMacChromeBundle(this.engine);
      processEnv = await this.getProcessEnv();
    } catch (launchError) {
      this.launchPromise.reject(launchError as Error);
      setImmediate(() => this.notifyClosed());
      // will bomb here
      await this.launchPromise.promise;
    }

    for (let attempt = 1; ; attempt += 1) {
      let browserProcess: BrowserProcess | undefined;
      try {
        browserProcess = new BrowserProcess(this.engine, processEnv, this.temporaryProfile);
        this.process = browserProcess;

        this.connection = new Connection(browserProcess.transport);
        this.devtoolsSession = this.connection.rootSession;

        this.bindDevtoolsEvents();

        // Pipe transport needs data send to detect if it is connected/functional
        browserProcess.transport.send('');
        await browserProcess.isProcessFunctionalPromise;
        // Needs to be after isProcessFunctionalPromise to make sure our transport is ready
        await this.testConnection();
        await this.loadExtensions();

        if (this.engine.isHeaded)
          this.preferencesInterceptor = new DevtoolsPreferences(this.engine);
        // An attempt may still fail after the version handshake. A disconnect before
        // startup commits belongs to that attempt and can still be retried.
        if (this.connection.isClosed) throw new Error('Chrome disconnected during startup');
        this.connection.once('disconnected', this.notifyClosed.bind(this));
        browserProcess.once('close', () => this.notifyClosed());

        this.launchPromise.resolve();
        log.stats('Browser.Launched', {
          ...this.version,
          executablePath: this.engine.executablePath,
          desiredFullVersion: this.engine.fullVersion,
          sessionId: null,
          parentLogId,
        });

        void this.logRendering(parentLogId);

        return this;
      } catch (caughtError) {
        let err = caughtError as NodeJS.ErrnoException;
        if (!browserProcess) {
          // the process could not be created: nothing to clean up or retry
          this.launchPromise.reject(err);
          setImmediate(() => this.notifyClosed());
          break;
        }
        // If Chrome quit on its own, say how before we kill it (a kill would report SIGKILL instead)
        const chromeExit = await Promise.race([
          browserProcess.exited.promise,
          new Promise<null>(resolve => setTimeout(() => resolve(null), 1e3).unref()),
        ]);
        await browserProcess.close();

        // Chrome 143 on Linux occasionally segfaults in its first ~100 ms, before DevTools answers (about
        // 1 launch in several hundred). Nothing we send causes it, and a second process starts normally.
        if (attempt === 1 && chromeExit?.signal && !this.isShuttingDown) {
          log.warn('Browser.LaunchCrashed.Retrying', {
            signal: chromeExit.signal,
            chromeStderr: browserProcess.launchStderr.join('\n'),
            parentLogId,
            sessionId: null,
          });
          continue;
        }

        // give it a second to read errors
        const processError = await browserProcess.isProcessFunctionalPromise.catch(error => error);

        let message = 'Failed to launch Chrome!';
        if (err.code === 'EPIPE' && processError) err = processError;
        if (err.code !== 'EPIPE') {
          message += ` ${err.message}`;
        }

        if (chromeExit) {
          message += `\n\nChrome exited by itself (exit code: ${chromeExit.code}, signal: ${chromeExit.signal}).`;
        }
        if (browserProcess.launchStdout.length) {
          message += `\n\nChrome Stdout:\n\t${browserProcess.launchStdout.join('\n\t')}`;
        }
        if (browserProcess.launchStderr.length) {
          message += `\n\n\nSometimes a reason can be found in the Chrome Stderr logs:\n\t${browserProcess.launchStderr.join(
            '\n\t',
          )}`;
        }
        const launchError = new BrowserLaunchError(
          message,
          (err.stack ?? '').split(/\r?\n/).slice(1).join('\n'),
        );

        this.launchPromise.reject(launchError);
        log.stats('Browser.LaunchError', {
          launchError,
          parentLogId,
          chromeStderr: browserProcess.launchStderr.join('\n'),
          sessionId: null,
        });
        setImmediate(() => this.notifyClosed());
      }
      break;
    }
    // rejects with the launch error
    await this.launchPromise.promise;
    return this;
  }

  public async newContext(options: IBrowserContextCreateOptions = {}): Promise<BrowserContext> {
    if (this.hasShutDown) throw new CanceledPromiseError('This Browser has been shut down');
    if (!this.isLaunchStarted) throw new Error('This Browser has not had launch() called on it');

    const launchError = await this.launchPromise.promise;
    if (launchError) throw launchError;

    if (this.isShuttingDown) throw new Error('Shutting down');

    options.isIncognito ??= true;

    const existing = !options.isIncognito && this.defaultBrowserContext;
    if (existing) {
      existing.proxy = options.proxy;
      return existing;
    }
    const context = new BrowserContext(this, options.isIncognito, options);
    try {
      if (options.isIncognito) await context.open();
      await this.onNewContext(context, options.hooks);
      return context;
    } catch (error) {
      // The constructor subscribes to protocol messages even before open has returned an id.
      await context
        .close()
        .catch(cleanupError =>
          log.warn('Browser.ContextCleanup', { error: cleanupError, sessionId: null }),
        );
      throw error;
    }
  }

  public async connectToPage(
    targetId: string,
    options: IPageCreateOptions,
    hooks?: IBrowserContextHooks,
  ): Promise<Page | undefined> {
    this.connectOnlyToPageTargets ??= new Map();
    const request = { options, hooks };
    this.connectOnlyToPageTargets.set(targetId, request);
    try {
      await this.devtoolsSession.send('Target.attachToTarget', { targetId, flatten: true });
    } catch (error) {
      if (this.connectOnlyToPageTargets.get(targetId) === request)
        this.connectOnlyToPageTargets.delete(targetId);
      throw error;
    }
    await new Promise(setImmediate);
    for (const context of this.browserContextsById.values()) {
      const page = context.pagesById.get(targetId);
      if (page) {
        await page.isReady;
        return page;
      }
    }
  }

  public async getAllPageTargets(): Promise<TargetInfo[]> {
    const targets = await this.devtoolsSession.send('Target.getTargets');
    return targets.targetInfos.filter(x => x.type === 'page');
  }

  public getBrowserContext(id: string | undefined): BrowserContext | undefined {
    const context = this.browserContextsById.get(id);
    if (context) return context;
    const fallback = this.defaultBrowserContext;
    // An explicitly shared browser lets its external driver open additional contexts.
    if (!this.allowExternalDriver && fallback?.reportedId && id !== fallback.reportedId)
      return undefined;
    return fallback;
  }

  public isEqualEngine(engine: IBrowserEngine): boolean {
    if (this.engine.executablePath !== engine.executablePath) return false;
    // eg, a Chrome showing macOS fonts can't serve a Windows session (#265)
    if (envKey(this.engine.env) !== envKey(engine.env)) return false;
    // eg, a native-mode session's Chrome has fewer flags than an emulating one's
    if (this.engine.launchArguments.length !== engine.launchArguments.length) return false;
    // TODO order can mess this up, but sorting this can also alter it?
    for (let i = 0; i < engine.launchArguments.length; i += 1) {
      const launchArg = engine.launchArguments[i];
      if (
        this.temporaryProfile &&
        generatedProfiles.has(engine) &&
        launchArg.startsWith('--user-data-dir=')
      )
        continue;
      if (this.engine.launchArguments[i] !== launchArg) return false;
    }
    return true;
  }

  private didNotifyClose = false;

  private notifyClosed(): void {
    if (this.didNotifyClose) return;
    this.didNotifyClose = true;
    this.emit('close');
  }

  public async close(): Promise<void | Error> {
    if (this.isShuttingDown) return this.isShuttingDown;
    if (!this.isLaunchStarted) return;

    const parentLogId = log.stats('Browser.Closing');
    this.isLaunchStarted = false;
    this.isShuttingDown = this.shutDown();
    try {
      return await this.isShuttingDown;
    } finally {
      this.notifyClosed();
      this.removeAllListeners();
      log.stats('Browser.Closed', { parentLogId, sessionId: null });
    }
  }

  private async shutDown(): Promise<void | Error> {
    if (this.process?.isProcessFunctionalPromise?.isResolved === false) await this.process.close();
    const launchError = await this.launchPromise.promise.catch((error: Error) => error);
    this.hasShutDown = true;
    const contexts = await Promise.allSettled(
      Array.from(this.browserContextsById.values(), async context => context.close()),
    );
    const errors: Error[] = launchError ? [launchError] : [];
    for (const result of contexts) {
      if (result.status === 'rejected') errors.push(result.reason);
    }
    for (const cleanup of [
      () => this.process?.close(),
      () => this.connection?.dispose(),
      () => this.releaseVirtualDisplay(),
    ]) {
      try {
        await cleanup();
      } catch (error) {
        errors.push(error as Error);
      }
    }
    for (const error of errors) log.warn('Browser.Closing:Error', { sessionId: null, error });
    return errors[0];
  }

  public get canReuse(): boolean {
    return !this.isShuttingDown && !this.hasShutDown && this.isConnected();
  }

  public isConnected(): boolean {
    return !!this.connection && !this.connection.isClosed;
  }

  public setUserDataDir(): void {
    const args = this.engine.launchArguments;
    if (args.some(x => x === '--user-data-dir' || x.startsWith('--user-data-dir='))) return;
    if (!this.engine.userDataDir) {
      this.temporaryProfile = Path.join(
        os.tmpdir(),
        `${instanceId}-${this.id}-${this.engine.fullVersion.replace(/\./g, '-')}`,
      );
      this.engine.userDataDir = this.temporaryProfile;
      generatedProfiles.set(this.engine, this.temporaryProfile);
    }
    args.push(`--user-data-dir=${this.engine.userDataDir}`);
  }

  protected bindDevtoolsEvents(): void {
    this.connection?.on('on-attach', this.emit.bind(this, 'new-session'));
    this.devtoolsSession.on('Target.attachedToTarget', this.onAttachedToTarget.bind(this));
    this.devtoolsSession.on('Target.detachedFromTarget', this.onDetachedFromTarget.bind(this));
    this.devtoolsSession.on('Target.targetCreated', this.onTargetCreated.bind(this));
    this.devtoolsSession.on('Target.targetInfoChanged', this.onTargetInfoChanged.bind(this));
    this.devtoolsSession.on('Target.targetDestroyed', this.onTargetDestroyed.bind(this));
    this.devtoolsSession.on('Target.targetCrashed', this.onTargetCrashed.bind(this));
  }

  protected async testConnection(): Promise<void> {
    await this.devtoolsSession.send('Target.setAutoAttach', {
      autoAttach: true,
      waitForDebuggerOnStart: true,
      flatten: true,
    });

    await this.devtoolsSession.send('Target.setDiscoverTargets', {
      discover: true,
    });
    this.version = await this.devtoolsSession.send('Browser.getVersion');
  }

  /**
   * Branded Chrome ignores --load-extension since Chrome 137; DevTools' Extensions.loadUnpacked is
   * the supported route. enableInIncognito lets the extension run in the off-the-record contexts Hero gives each
   * session (Chrome 158 honours it; without it content scripts run only in the default context).
   * Chrome added enableInIncognito in 146; older Chrome ignores it, so the extension would load but never run.
   */
  private async loadExtensions(): Promise<void> {
    if (this.extensions.length && this.majorVersion < Browser.minExtensionsMajorVersion) {
      throw new Error(
        `Unpacked extensions need Chrome ${Browser.minExtensionsMajorVersion} or newer (this is Chrome ${this.majorVersion}): ` +
          `older Chrome can't run an extension in the incognito browser contexts Hero gives each session.`,
      );
    }
    for (const path of this.extensions) {
      try {
        const { id } = await (this.devtoolsSession as any).send('Extensions.loadUnpacked', {
          path,
          enableInIncognito: true,
        });
        this.extensionIdsByPath[path] = id;
      } catch (error) {
        (error as Error).message =
          `Could not load the extension at ${path}: ${(error as Error).message}`;
        throw error;
      }
    }
    if (this.extensions.length) {
      log.info('Browser.ExtensionsLoaded', {
        extensionIdsByPath: this.extensionIdsByPath,
        sessionId: null,
      });
    }
  }

  private applyDefaultLaunchArgs(options: IBrowserUserConfig): void {
    const disableMitm = env.disableMitm || options.disableMitm;
    const launchArgs = [
      ...this.engine.launchArguments.filter(arg => {
        // A reused engine can still carry flags from the previous launch.
        if (disableMitm && arg === '--ignore-certificate-errors') return false;
        return options.useRemoteDebuggingPort
          ? arg !== '--remote-debugging-pipe'
          : !arg.startsWith('--remote-debugging-port=');
      }),
      '--no-startup-window',
      '--use-mock-keychain', // Use mock keychain on Mac to prevent blocking permissions dialogs
      '--disable-features=AimEnabled', // Disable ai search assist eligibility (this causes unexpected internal network traffic otherwise: "https://www.google.com/async/folae?async=_fmt:pb")
    ];

    if (!disableMitm) {
      launchArgs.push('--ignore-certificate-errors');
    }

    if (options.proxyPort !== undefined && !launchArgs.some(x => x.startsWith('--proxy-server'))) {
      launchArgs.push(
        // Use proxy for localhost URLs
        '--proxy-bypass-list=<-loopback>',
        `--proxy-server=127.0.0.1:${options.proxyPort}`,
      );
    }

    if (this.extensions.length) {
      // Extensions.loadUnpacked answers "Method not available." without it (Chrome 143)
      launchArgs.push('--enable-unsafe-extension-debugging');
    }

    if (options.disableGpu === true) launchArgs.push('--disable-gpu');
    if (options.noChromeSandbox === true) {
      launchArgs.push('--no-sandbox');
    } else if (os.platform() === 'linux') {
      const runningAsRoot = process.geteuid && process.geteuid() === 0;
      if (runningAsRoot) {
        console.warn(
          'WARNING: Agent is being run under "root" user - disabling Chrome sandbox! ' +
            'Run under regular user to get rid of this warning, or set ULX_NO_CHROME_SANDBOX=true where Core runs.',
        );
        launchArgs.push('--no-sandbox');
      }
    }
    this.engine.useRemoteDebuggingPort = !!options.useRemoteDebuggingPort;
    if (this.engine.useRemoteDebuggingPort) {
      launchArgs.push('--remote-debugging-port=0');
    } else {
      launchArgs.push('--remote-debugging-pipe');
    }

    const displayMode =
      options.displayMode ?? (options.showChrome === true ? 'headed' : 'headless');
    if (!displayModes.includes(displayMode)) {
      throw new Error(
        `displayMode must be one of ${displayModes.join(', ')} (got "${displayMode}")`,
      );
    }
    this.engine.isVirtualDisplay = displayMode === 'virtual';
    this.engine.isHeaded ||= displayMode !== 'headless';
    // a headed Chrome with a new profile otherwise opens a first-run dialog that holds up DevTools
    if (this.engine.isHeaded) launchArgs.push('--no-first-run');
    // Headed Chrome with no usable GPU has no WebGL at all unless it may fall back to SwiftShader,
    // which headless Chrome uses anyway. With a GPU, Chrome still renders on it.
    if (this.engine.isVirtualDisplay) {
      launchArgs.push(
        '--enable-unsafe-swiftshader',
        // Every page gets its own window on one screen, so all but the top one are covered. Chrome
        // would treat those as hidden (no painting, no requestAnimationFrame); headless Chrome
        // treats every page as visible, and so does this.
        '--disable-backgrounding-occluded-windows',
      );
    }
    // If we're headed, we can support new headless mode
    if (!this.engine.isHeaded) {
      const majorVersion = this.engine.fullVersion.split('.').map(Number)[0];
      if (majorVersion < 115) {
        throw new Error(
          `ERROR: Running unblocked headless with chrome < 115 (${majorVersion}) is not supported anymore.
            This is because we rely on the new headless mode of recent chrome versions.
            To fix this problem either use a newer chrome version or run unblocked in headed (showChrome) mode.`,
        );
      }

      this.engine.isHeadlessNew = true;
      launchArgs.push('--headless=new');
    }
    // Make sure we don't pass duplicates so we can reuse browsers
    this.engine.launchArguments = [...new Set(launchArgs)];
  }

  private onAttachedToTarget(event: Protocol.Target.AttachedToTargetEvent): void {
    const { targetInfo, sessionId } = event;
    const connection = this.connection;
    if (!connection) return;

    this.getBrowserContext(targetInfo.browserContextId)?.targetsById.set(
      targetInfo.targetId,
      targetInfo,
    );

    const isDevtoolsPanel = targetInfo.url.startsWith('devtools://devtools');
    const isContextLess = !targetInfo.browserContextId;
    const pageRequest = this.connectOnlyToPageTargets?.get(targetInfo.targetId);
    // an extension's own pages (background, offscreen, options) are not the session's tabs
    const isExtensionPage =
      targetInfo.type !== 'service_worker' && targetInfo.url.startsWith('chrome-extension://');
    if (
      isContextLess ||
      isExtensionPage ||
      (event.targetInfo.type === 'page' &&
        !isDevtoolsPanel &&
        this.connectOnlyToPageTargets &&
        !pageRequest)
    ) {
      if (this.debugLog) {
        log.stats('Not connecting to target', { event, sessionId: null });
      }

      if (event.waitingForDebugger) {
        connection
          .getSession(sessionId)
          ?.send('Runtime.runIfWaitingForDebugger')
          .catch(() => null)
          .then(() => this.devtoolsSession.send('Target.detachFromTarget', { sessionId }))
          .catch(() => null);
        return;
      }
      if (targetInfo.attached) {
        this.devtoolsSession.send('Target.detachFromTarget', { sessionId }).catch(() => null);
      }
      return;
    }
    if (this.debugLog) {
      log.stats('onAttachedToTarget', { event, sessionId: null });
    }
    if (
      this.connectOnlyToPageTargets &&
      pageRequest &&
      !this.browserContextsById.has(targetInfo.browserContextId)
    ) {
      if (this.debugLog) {
        log.stats('Creating BrowserContext for connectOnlyToPageTargets.', {
          browserContextId: targetInfo.browserContextId,
          sessionId: null,
        });
      }
      const context = new BrowserContext(this, false);
      context.hooks = pageRequest.hooks ?? {};
      context.id = targetInfo.browserContextId;
      context.targetsById.set(targetInfo.targetId, targetInfo);

      void this.onNewContext(context);
    }

    if (targetInfo.type === 'page' && !isDevtoolsPanel) {
      const devtoolsSession = connection.getSession(sessionId);
      const context = this.getBrowserContext(targetInfo.browserContextId);
      if (!context || !devtoolsSession) {
        // a tab in a context Hero didn't create (eg, opened by another CDP client): let it run
        // instead of leaving it paused for a debugger that never comes
        if (this.debugLog)
          log.stats('Releasing page in unknown context', { event, sessionId: null });
        devtoolsSession
          ?.send('Runtime.runIfWaitingForDebugger')
          .catch(() => null)
          .then(() => this.devtoolsSession.send('Target.detachFromTarget', { sessionId }))
          .catch(() => null);
        return;
      }
      if (pageRequest) {
        context.addPageInitializationOptions(
          { [targetInfo.targetId]: pageRequest.options },
          pageRequest.hooks ?? {},
        );
      }
      context.onPageAttached(devtoolsSession, targetInfo).catch(console.error);
      return;
    }

    if (targetInfo.type === 'shared_worker') {
      const devtoolsSession = connection.getSession(sessionId);
      if (!devtoolsSession) return;
      const context = this.getBrowserContext(targetInfo.browserContextId);
      context
        ?.onSharedWorkerAttached(devtoolsSession, targetInfo, event.waitingForDebugger)
        .catch(() => null);
    }

    if (targetInfo.type === 'service_worker') {
      const devtoolsSession = connection.getSession(sessionId);
      if (!devtoolsSession) return;

      // Chrome starts its own extensions' service workers (such as Hangouts' thunk.js) inside new
      // browser contexts. They belong to no page, so don't hand them to one.
      const isExtensionWorker = targetInfo.url.startsWith('chrome-extension://');
      if (!isExtensionWorker) {
        const context = this.getBrowserContext(targetInfo.browserContextId);
        context
          ?.onSharedWorkerAttached(devtoolsSession, targetInfo, event.waitingForDebugger)
          .catch(() => null);
      }
      if (event.waitingForDebugger || isExtensionWorker) {
        devtoolsSession
          .send('Runtime.runIfWaitingForDebugger')
          .catch(() => null)
          .then(() => this.devtoolsSession.send('Target.detachFromTarget', { sessionId }))
          .catch(() => null);
      }
    }

    if (isDevtoolsPanel) {
      const devtoolsSession = connection.getSession(sessionId);
      if (!devtoolsSession) return;
      const context = this.getBrowserContext(targetInfo.browserContextId);

      this.preferencesInterceptor?.installOnConnect(devtoolsSession).catch(() => null);
      if (this.hooks !== context?.hooks)
        void this.hooks?.onDevtoolsPanelAttached?.(devtoolsSession).catch(() => null);
      context?.onDevtoolsPanelAttached(devtoolsSession, targetInfo);
      return;
    }

    if (event.waitingForDebugger && targetInfo.type === 'other') {
      const devtoolsSession = connection.getSession(sessionId);
      if (!devtoolsSession) return;
      // Ideally, detaching should resume any target, but there is a bug in the backend.
      devtoolsSession
        .send('Runtime.runIfWaitingForDebugger')
        .catch(() => null)
        .then(() => this.devtoolsSession.send('Target.detachFromTarget', { sessionId }))
        .catch(() => null);
    }
  }

  private onTargetInfoChanged(event: Protocol.Target.TargetInfoChangedEvent): void {
    const { targetInfo } = event;
    this.getBrowserContext(targetInfo.browserContextId)?.targetsById.set(
      targetInfo.targetId,
      targetInfo,
    );
  }

  private async onTargetCreated(event: Protocol.Target.TargetCreatedEvent): Promise<void> {
    const { targetInfo } = event;
    if (this.debugLog) {
      log.stats('onTargetCreated', { targetInfo, sessionId: null });
    }
    this.getBrowserContext(targetInfo.browserContextId)?.targetsById.set(
      targetInfo.targetId,
      targetInfo,
    );

    if (targetInfo.type === 'page' && !targetInfo.attached) {
      const context = this.getBrowserContext(targetInfo.browserContextId);
      try {
        await context?.attachToTarget(targetInfo.targetId);
      } catch (error) {
        if (
          error instanceof CanceledPromiseError ||
          (error instanceof Error && /No target with given id|Target closed/i.test(error.message))
        )
          return;
        log.warn('Browser.AttachFailed', { error, sessionId: null });
      }
    }
  }

  private onTargetDestroyed(event: Protocol.Target.TargetDestroyedEvent): void {
    const { targetId } = event;
    this.connectOnlyToPageTargets?.delete(targetId);
    if (this.debugLog) {
      log.stats('onTargetDestroyed', { targetId, sessionId: null });
    }
    for (const context of this.browserContextsById.values()) {
      context.targetDestroyed(targetId);
    }
  }

  private onTargetCrashed(event: Protocol.Target.TargetCrashedEvent): void {
    const { targetId, errorCode, status } = event;
    if (status === 'killed') {
      for (const context of this.browserContextsById.values()) {
        context.targetKilled(targetId, errorCode);
      }
    }
  }

  private onDetachedFromTarget(event: Protocol.Target.DetachedFromTargetEvent): void {
    const targetId = event.targetId;
    if (!targetId) return;
    for (const [, context] of this.browserContextsById) {
      context.onTargetDetached(targetId);
    }
  }

  private async onNewContext(
    context: BrowserContext,
    hooks?: IBrowserContextCreateOptions['hooks'],
  ): Promise<void> {
    const id = context.id;
    this.browserContextsById.set(id, context);
    context.once('close', () => this.browserContextsById.delete(id));
    this.emit('new-context', { context });
    await ((hooks ?? this.hooks) as IBrowserHooks).onNewBrowserContext?.(context);
  }

  /** Logs whether Chrome renders on a GPU or in software (SwiftShader, llvmpipe). */
  private async logRendering(parentLogId: number): Promise<void> {
    try {
      const { gpu } = await this.devtoolsSession.send('SystemInfo.getInfo');
      const device = gpu.devices.find(x => x.deviceString) ?? gpu.devices[0];
      const renderer = device?.deviceString ?? 'unknown';
      this.rendering = {
        renderer,
        isSoftware: /swiftshader|llvmpipe|softpipe|software/i.test(renderer),
      };
      log.info('Browser.Rendering', { ...this.rendering, parentLogId, sessionId: null });
    } catch (error) {
      log.info('Browser.Rendering', { error, parentLogId, sessionId: null });
    }
  }

  /** Chrome's environment: on Hero's virtual display (displayMode "virtual"), its DISPLAY. */
  private async getProcessEnv(): Promise<NodeJS.ProcessEnv | undefined> {
    const engineEnv =
      this.engine.env && Object.keys(this.engine.env).length ? this.engine.env : null;
    if (!this.engine.isVirtualDisplay)
      return engineEnv ? { ...process.env, ...engineEnv } : undefined;
    this.virtualDisplay ??= await VirtualDisplay.acquire();
    // a browser that exits without close() (a crash) still gives the display back
    this.once('close', () => void this.releaseVirtualDisplay());
    // Do not let an inherited Wayland session take precedence over the virtual X display.
    const displayEnv: NodeJS.ProcessEnv = {
      ...process.env,
      ...engineEnv,
      DISPLAY: this.virtualDisplay.display,
      XDG_SESSION_TYPE: 'x11',
    };
    delete displayEnv.WAYLAND_DISPLAY;
    delete displayEnv.WAYLAND_SOCKET;
    return displayEnv;
  }

  private releaseVirtualDisplay(): Promise<void> {
    if (this.virtualDisplay) {
      const display = this.virtualDisplay;
      this.virtualDisplay = undefined;
      this.virtualDisplayRelease = VirtualDisplay.release(display);
    }
    return this.virtualDisplayRelease ?? Promise.resolve();
  }
}

function envKey(values: Record<string, string> | undefined): string {
  if (!values) return '';
  return Object.keys(values)
    .sort()
    .map(key => `${key}=${values[key]}`)
    .join('\n');
}

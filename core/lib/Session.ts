import { nanoid } from 'nanoid';
import Log, { ILogEntry, LogEvents, loggerSessionIdNames } from '@stag-org/commons/lib/Logger';
import RequestSession, {
  IResourceStateChangeEvent,
  ISocketEvent,
} from '@stag-org/unblocked-agent-mitm/handlers/RequestSession';
import Callsite from '@stag-org/commons/lib/Callsite';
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
import DevtoolsSessionLogger from '@stag-org/unblocked-agent/lib/DevtoolsSessionLogger';
import Page from '@stag-org/unblocked-agent/lib/Page';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import { IEmulatorOptions } from '@stag-org/default-browser-emulator';
import IViewport from '@stag-org/unblocked-specification/agent/browser/IViewport';
import * as Fs from 'fs';
import * as Path from 'path';
import ISessionRegistry from '../interfaces/ISessionRegistry';
import Tab from './Tab';
import UserProfile from './UserProfile';
import InjectedScripts from './InjectedScripts';
import CommandRecorder from './CommandRecorder';
import CorePlugins from './CorePlugins';
import Core from '../index';
import SessionDb from '../dbs/SessionDb';
import { ICommandableTarget } from './CommandRunner';
import Commands from './Commands';
import { IRemoteEmitFn, IRemoteEventListener } from '../interfaces/IRemoteEventListener';
import { IOutputChangeRecord } from '../models/OutputTable';
import env from '../env';
import DetachedAssets from './DetachedAssets';
import { assertValidSessionId } from './SessionIds';
import { redactSessionOptions } from './redactSecrets';
import { createSessionToken, hashSessionToken } from './SessionTokens';
import DirectRequests from './DirectRequests';
import { IHttpRequestInit, IHttpResponse } from '@stag-org/hero-interfaces/IHttpRequest';

const { version } = require('../package.json');

const { log } = Log(module);

// Session options that choose what Core launches and how. Core takes them from a client only when the client is the
// program that runs Core (a trusted connection) or the operator sets HeroCore.allowClientLaunchOptions, and they
// cannot change once the session has started.
const launchOptionKeys = [
  'browserEngine',
  'executablePath',
  'launchArguments',
  'proxyPort',
  'noChromeSandbox',
  'useRemoteDebuggingPort',
  'allowExternalDriver',
];

// Older custom registries provide get() but no matching reader release.
function acquireReader(registry: ISessionRegistry, id: string, path?: string): Promise<SessionDb> {
  return registry.release ? registry.retain(id, path) : registry.get(id, path);
}

function normalizeBooleanOptions(options: ISessionCreateOptions): void {
  for (const key of Object.keys(options)) {
    if (
      key === 'showChrome' ||
      key === 'showChromeAlive' ||
      key === 'showChromeInteractions' ||
      key === 'pageConsole' ||
      key === 'pageErrors' ||
      key === 'sessionKeepAlive' ||
      key === 'sessionPersistence'
    ) {
      const v = options[key];
      if (typeof v === 'string') {
        options[key] = Boolean(JSON.parse((v as string).toLowerCase()));
      }
    }
  }
}

function definedOptions(options: ISessionCreateOptions): ISessionCreateOptions {
  return Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined));
}

function assertNoLaunchOptions(options: ISessionCreateOptions, isTrustedClient: boolean): void {
  if (isTrustedClient || Core.allowClientLaunchOptions) return;
  for (const key of launchOptionKeys) {
    const value = (options as Record<string, unknown>)[key];
    if (value === undefined || value === null || value === false) continue;
    throw new Error(
      `Core does not take the ${key} option from a client, because it chooses how Core launches Chrome. An operator can allow it with HeroCore.allowClientLaunchOptions = true or ULX_ALLOW_CLIENT_LAUNCH_OPTIONS=true, and a script that runs Core in its own process can add its connection with { trusted: true }.`,
    );
  }
}

export default class Session
  extends TypedEventEmitter<{
    closing: void;
    closed: { waitForPromise?: Promise<any> };
    resumed: void;
    'will-close': { waitForPromise?: Promise<any> };
    'kept-alive': { message: string };
    'tab-created': { tab: Tab };
    'all-tabs-closed': void;
    output: { changes: IOutputChangeRecord[] };
    'collected-asset': {
      type: 'resource' | 'snippet' | 'element';
      asset: IDataSnippet | IDetachedElement | IDetachedResource;
    };
  }>
  implements ICommandableTarget, IRemoteEventListener
{
  public static events = new TypedEventEmitter<{
    new: { session: Session };
    closed: { id: string; databasePath: string };
  }>();

  private static readonly owned = new WeakMap<Core, Set<Session>>();
  private readonly closedTabResults: NonNullable<ISessionSummary['challenges']>['results'] = [];
  private finalization?: Promise<void>;
  private static readonly byId: { [id: string]: Session } = Object.create(null);
  private readonly forwardedKeepAliveIds = new Set<string>();

  public readonly id: string;
  // set by activateAgent, which the constructor calls
  public plugins!: CorePlugins;

  public get browserEngine(): IBrowserEngine | undefined {
    return this.emulationProfile.browserEngine;
  }

  public get userProfile(): IUserProfile | undefined {
    return this.options.userProfile;
  }

  public get mode(): ISessionCreateOptions['mode'] {
    return this.options.mode;
  }

  public get viewport(): IViewport | undefined {
    return this.emulationProfile.viewport;
  }

  public readonly createdTime: number;

  public bypassResourceRegistrationForHost?: URL;

  public get mitmRequestSession(): RequestSession {
    return this.agent.mitmRequestSession;
  }

  public browserContext?: BrowserContext;
  public commands: Commands;
  public db: SessionDb;
  public get resources(): Resources {
    return this.requireBrowserContext().resources;
  }

  public get websocketMessages(): WebsocketMessages {
    return this.requireBrowserContext().websocketMessages;
  }

  public tabsById = new Map<number, Tab>();

  public get isClosing(): boolean {
    return this._isClosing;
  }

  public get emulationProfile(): IEmulationProfile {
    return this.agent?.emulationProfile;
  }

  public awaitedEventEmitter = new TypedEventEmitter<{
    close: void;
    'rerun-stderr': string;
    'rerun-stdout': string;
    'rerun-kept-alive': void;
  }>();

  // set by activateAgent, which the constructor calls
  public agent!: Agent;

  /**
   * Returned only to the connection that creates this session. Another connection must present it to resume this
   * session or read its data.
   */
  public readonly sessionToken: string;
  public readonly sessionTokenHash: string;
  // other sessions whose data this session may read (eg, the session it resumes or replays), by id, with the
  // sessionTokenHash of the database that was checked
  public readonly readableSessionIds = new Map<string, string | undefined>();

  protected readonly logger: IBoundLog;
  protected hasLoadedUserProfile = false;
  protected directRequests?: DirectRequests;
  // set by activateAgent, which the constructor calls
  protected commandRecorder!: CommandRecorder;
  protected _isClosing = false;
  protected isResettingState = false;
  protected readonly logSubscriptionId: number;
  protected events = new EventSubscriber();

  private get sessionRegistry(): ISessionRegistry {
    return this.core.sessionRegistry;
  }

  protected constructor(
    readonly options: ISessionCreateOptions,
    public core: Core,
    // the client is the program that runs Core (see ConnectionToHeroClient.isTrusted)
    isTrustedClient = false,
    sessionToken = createSessionToken(),
  ) {
    super();
    if (core.isClosing) throw new Error('Cannot create a session on a closed Core');
    this.sessionToken = sessionToken;
    this.sessionTokenHash = hashSessionToken(sessionToken);

    normalizeBooleanOptions(options);
    options.sessionPersistence ??= core.options.disableSessionPersistence !== true;

    assertNoLaunchOptions(options, isTrustedClient);
    if (options.extensions?.length) {
      options.extensions = core.resolveExtensionPaths(options.extensions);
    } else {
      delete options.extensions;
    }

    // check the directory before the id is taken: a refused directory must not leave the id in use
    if (options.sessionDbDirectory) {
      options.sessionDbDirectory = core.resolveSessionDbDirectory(options.sessionDbDirectory);
      Fs.mkdirSync(options.sessionDbDirectory, { recursive: true });
    }
    this.createdTime = Date.now();
    this.id = this.assignId(options.sessionId);
    try {
      const customPath = options.sessionDbDirectory
        ? Path.join(options.sessionDbDirectory, `${this.id}.db`)
        : undefined;
      this.db = this.sessionRegistry.create(this.id, customPath);
      this.commands = new Commands(this.db);

      this.logger = log.createChild(module, { sessionId: this.id });
      if (options.sessionName) loggerSessionIdNames.set(this.id, options.sessionName);
      this.logSubscriptionId = LogEvents.subscribe(this.recordLog.bind(this));

      this.activateAgent(options);
    } catch (error) {
      // a half-built session must not keep its id, log subscription, database or pool agent
      this.releaseUnstartedSession();
      throw error;
    }
  }

  public getSummary(): ISessionSummary {
    const results = [
      ...this.closedTabResults,
      ...[...this.tabsById.values()].flatMap(tab => tab.challenges?.results ?? []),
    ];
    const count = (outcome: string): number => results.filter(x => x.outcome === outcome).length;
    let upstreamProxy: string | undefined;
    if (this.options.upstreamProxyUrl) {
      try {
        const url = new URL(this.options.upstreamProxyUrl);
        upstreamProxy = `${url.protocol}//${url.host}`;
      } catch {
        upstreamProxy = undefined;
      }
    }
    return {
      id: this.id,
      options: { ...this.options },
      challenges: {
        total: results.length,
        passed: count('passed'),
        failed: count('failed'),
        timeout: count('timeout'),
        userAgentString: this.emulationProfile?.userAgentOption?.string,
        upstreamProxy,
        results,
      },
    };
  }

  public isAllowedCommand(method: string): boolean {
    return this.commandRecorder.fnNames.has(method) || method === 'recordOutput';
  }

  public shouldWaitForCommandLock(method: string): boolean {
    return method !== 'resumeCommands' && method !== 'close' && method !== 'flush';
  }

  public getTab(id: number): Tab | undefined {
    return this.tabsById.get(id);
  }

  public newTab(): Promise<Tab | null> {
    return this.createTab();
  }

  public getTabs(): Promise<Tab[]> {
    return Promise.resolve([...this.tabsById.values()].filter(x => !x.isClosing));
  }

  public flush(): Promise<void> {
    this.logger.info('SessionFlushing');
    return Promise.resolve();
  }

  public getHeroMeta(): Promise<IHeroMeta> {
    return Promise.resolve(this.db.session.getHeroMeta());
  }

  public setSnippet(key: string, value: any, timestamp: number): Promise<void> {
    // setSnippet runs as a command, so there is a last command id
    const asset = this.db.snippets.insert(key, value, timestamp, this.commands.lastId!);
    this.emit('collected-asset', { type: 'snippet', asset });
    return Promise.resolve();
  }

  public async getCollectedAssetNames(
    fromSessionId: string,
  ): Promise<{ resources: string[]; elements: string[]; snippets: string[] }> {
    return this.readAssets(fromSessionId, db => DetachedAssets.getNames(db));
  }

  public async getSnippets(fromSessionId: string, name: string): Promise<IDataSnippet[]> {
    return this.readAssets(fromSessionId, db => DetachedAssets.getSnippets(db, name));
  }

  public async getDetachedResources(
    fromSessionId: string,
    name: string,
  ): Promise<IDetachedResource[]> {
    return this.readAssets(fromSessionId, db => DetachedAssets.getResources(db, name));
  }

  public async getDetachedElements(
    fromSessionId: string,
    name: string,
  ): Promise<IDetachedElement[]> {
    if (!fromSessionId || fromSessionId === this.id) {
      for (const tab of this.tabsById.values()) await tab.pendingCollects();
    }
    return this.readAssets(fromSessionId || this.id, db => DetachedAssets.getElements(db, name));
  }

  private async readAssets<T>(id: string, read: (db: SessionDb) => T | Promise<T>): Promise<T> {
    if (id === this.id) return read(this.db);
    const registry = this.sessionRegistry;
    const db = await acquireReader(registry, id, this.getCustomSessionPath(id));
    try {
      return await read(db);
    } finally {
      await registry.release?.(db);
    }
  }

  /** The path the session reads another session's database from, when it is not in Core's default directory. */
  public getCustomSessionPath(sessionId: string): string | undefined {
    return this.options.sessionDbDirectory
      ? Path.join(this.options.sessionDbDirectory, `${sessionId}.db`)
      : undefined;
  }

  /**
   * Send an HTTP request with this session's identity (TLS, HTTP/2 settings, headers, cookies, proxy) and no tab.
   * Works with and without a browser (mode: 'browserless').
   */
  public async request(url: string, init?: IHttpRequestInit): Promise<IHttpResponse> {
    this.directRequests ??= new DirectRequests(this);
    return await this.directRequests.request(url, init);
  }

  /**
   * The browser-level DevTools WebSocket URL of a session created with `allowExternalDriver` (#55),
   * for Patchright's `chromium.connectOverCDP` or Puppeteer's `connect`. Chrome binds it to 127.0.0.1.
   */
  public async getCdpEndpoint(): Promise<string> {
    if (!this.options.allowExternalDriver) {
      throw new Error(
        'Create the session with `allowExternalDriver: true` to get its CDP endpoint.',
      );
    }
    if (this.mode === 'browserless') {
      throw new Error('A browserless session has no browser to drive.');
    }
    const endpoint = await this.browserContext?.browser.remoteDebuggingUrl;
    if (!endpoint) throw new Error("This session's browser has no debugging port.");
    return endpoint;
  }

  public async openBrowser(): Promise<void> {
    if (this.mode === 'browserless') {
      // no browser, but the same network setup: proxy exit check, timezone and locale from the exit IP
      await this.agent.openHttpOnly();
      this.listenForNetworkEvents();
      this.db.session.updateConfiguration(this.getConfiguration());
      return;
    }
    const agent = this.agent;
    const browserContext = await agent.open();
    this.browserContext = browserContext;
    this.events.on(
      browserContext.devtoolsSessionLogger!,
      'devtools-message',
      this.onDevtoolsMessage.bind(this),
      true,
    );
    if (this.userProfile) {
      await UserProfile.installCookies(this);
    }

    agent.plugins.hook({
      onNewPage: async page => {
        await Promise.all([
          InjectedScripts.install(page, this.options.showChromeInteractions),
          // the Console domain this needs can get a session detected, so it's on only when asked for
          this.options.pageConsole === true ? page.relayConsoleMessages() : undefined,
        ]);
      },
      onNewFrameProcess: frame =>
        frame.page
          ? InjectedScripts.install(
              frame.page,
              this.options.showChromeInteractions,
              frame.devtoolsSession,
            )
          : Promise.resolve(),
    });

    this.listenForNetworkEvents();

    const resources = browserContext.resources;
    this.events.on(resources, 'change', this.onResource.bind(this));
    this.events.on(resources, 'cookie-change', this.onCookieChange.bind(this));
    this.events.on(resources, 'merge', this.onResourceNeedsMerge.bind(this));
    this.events.on(resources, 'browser-loaded', this.onBrowserLoadedResource.bind(this));
    this.events.on(resources, 'browser-requested', this.onBrowserRequestedResource.bind(this));

    this.events.on(this.websocketMessages, 'new', this.onWebsocketMessage.bind(this));
    agent.mitmRequestSession.respondWithHttpErrorStacks =
      this.mode === 'development' && this.options.showChromeInteractions === true;

    if (this.options.upstreamProxyIpMask) {
      this.db.session.updateConfiguration(this.getConfiguration());
    }
  }

  public exportUserProfile(): Promise<IUserProfile> {
    return UserProfile.export(this);
  }

  /** Resolves null in browserless mode, which has no browser to open a tab in. */
  public async createTab(): Promise<Tab | null> {
    if (this.mode === 'browserless') return null;
    const browserContext = this.requireBrowserContext();

    let page: Page;

    // if first tab, install session storage
    if (
      !this.hasLoadedUserProfile &&
      Object.values(this.userProfile?.storage ?? {}).some(
        x => x.indexedDB.length || x.sessionStorage.length || x.localStorage.length,
      )
    ) {
      page = await browserContext.newPage({
        groupName: 'session',
        runPageScripts: false,
        enableDomStorageTracker: false,
      });
      await UserProfile.installStorage(this, page);
      this.hasLoadedUserProfile = true;
    } else {
      page = await browserContext.newPage({
        groupName: 'session',
      });
    }

    const first = this.tabsById.size === 0;
    const tab = Tab.create(this, page);
    this.recordTab(tab);
    this.registerTab(tab);
    await tab.isReady;

    if (first) this.db.session.updateConfiguration(this.getConfiguration());
    return tab;
  }

  public getLastActiveTab(): Tab | null {
    if (!this.commands) return null;
    for (let idx = this.commands.history.length - 1; idx >= 0; idx -= 1) {
      const command = this.commands.history[idx];
      if (command.tabId) {
        const tab = this.tabsById.get(command.tabId);
        if (tab && !tab.isClosing) return tab;
      }
    }
    // if there are open tabs, send these as next option
    for (const tab of this.tabsById.values()) {
      if (!tab.isClosing) return tab;
    }
    return null;
  }

  public async resetStorage(): Promise<void> {
    const securityOrigins = new Set<string>();
    this.isResettingState = true;
    try {
      for (const tab of this.tabsById.values()) {
        const clearPromises: Promise<void>[] = [];
        for (const frame of tab.frameEnvironmentsById.values()) {
          const origin = frame.frame.securityOrigin;
          if (!securityOrigins.has(origin)) {
            const promise = tab.page.devtoolsSession
              .send('Storage.clearDataForOrigin', {
                origin,
                storageTypes: 'all',
              })
              .catch(err => err);
            clearPromises.push(promise);
            securityOrigins.add(origin);
          }
        }
        await Promise.all(clearPromises);
        await tab.close();
      }
      // after we're all the way cleared, install user profile again
      if (this.userProfile) {
        await UserProfile.installCookies(this);
      }
      // pop a new tab on
      await this.createTab();
    } finally {
      this.isResettingState = false;
    }
  }

  public async closeTabs(): Promise<void> {
    try {
      const promises: Promise<any>[] = [];
      for (const tab of this.tabsById.values()) {
        promises.push(tab.close());
      }
      await Promise.allSettled(promises);
    } catch (error) {
      this.logger.warn('Session.CloseTabsError', { error });
    }
  }

  /** Concurrent callers wait for the same finalization, including registry cleanup. */
  public async close(
    force = false,
  ): Promise<{ didKeepAlive: boolean; message?: string } | undefined> {
    if (this.finalization) {
      await this.finalization;
      return;
    }
    // if this session is set to keep alive and core isn't closing
    if (
      !force &&
      this.options.sessionKeepAlive &&
      !this.core.isClosing &&
      !this.commands.requiresScriptRestart
    ) {
      return await this.keepAlive();
    }

    this._isClosing = true;
    const owned = Session.owned.get(this.core);
    // Publish the promise before invoking hooks. The recorder itself is disposed
    // before registry cleanup, so subsequent closes must bypass it.
    this.finalization = Promise.resolve()
      .then(() => this.finalizeSession())
      .finally(() => owned?.delete(this));
    this.close = async () => {
      await this.finalization;
      return undefined;
    };
    await this.finalization;
  }

  public static async closeForCore(core: Core): Promise<Error[]> {
    const sessions = [...(this.owned.get(core) ?? [])];
    const results = await Promise.allSettled(
      sessions.map(session => session.finalization ?? session.close(true)),
    );
    return results.flatMap(r => (r.status === 'rejected' ? [r.reason as Error] : []));
  }

  private async finalizeSession(): Promise<void> {
    this.commands.cancelPausedCommands();

    let hookFailure: { error: unknown } | undefined;
    try {
      await this.willClose();
    } catch (error) {
      hookFailure = { error };
    }

    this.awaitedEventEmitter.emit('close');
    this.emit('closing');
    const start = this.logger.info('Session.Closing');

    await this.closeTabs().catch(() => null);
    await this.agent?.close()?.catch(() => null);

    this.logger.stats('Session.Closed', {
      parentLogId: start,
    });

    const closedEvent: { waitForPromise?: Promise<any> } = {};
    try {
      this.emit('closed', closedEvent);
      await closedEvent.waitForPromise;
    } catch (error) {
      this.logger.warn('Session.closeError', { error });
    }

    this.events.close();
    try {
      this.commandRecorder.finishSessionClose(hookFailure?.error);
    } catch (error) {
      this.logger.warn('Session.closeCommandError', { error });
    }
    this.commandRecorder.cleanup();
    this.plugins.cleanup();

    try {
      // should go last so we can capture logs
      this.db.session.close(Date.now());
      this.db.flush();
    } catch (error) {
      this.logger.warn('Session.closeDbSessionError', { error });
    }

    // NOTE: need to get sessionRegistry before cleaning up!
    const sessionRegistry = this.sessionRegistry;
    this.cleanup();

    this.removeAllListeners();

    try {
      await sessionRegistry.close(this.id, this.options.sessionPersistence === false, this.db.path);
    } catch {
      /* no-op */
    }

    const databasePath = this.db.path;
    Session.events.emit('closed', { id: this.id, databasePath });
    delete Session.byId[this.id];
    LogEvents.unsubscribe(this.logSubscriptionId);
    loggerSessionIdNames.delete(this.id);
    if (hookFailure) throw hookFailure.error;
  }

  public addRemoteEventListener(
    type: keyof Session['awaitedEventEmitter']['EventTypes'],
    emitFn: IRemoteEmitFn,
  ): Promise<{ listenerId: string }> {
    const listener = this.commands.observeRemoteEvents(type, emitFn);
    this.awaitedEventEmitter.on(type, listener.listenFn);
    return Promise.resolve({ listenerId: listener.id });
  }

  public removeRemoteEventListener(listenerId: string): Promise<any> {
    const details = this.commands.takeRemoteEventListener(listenerId);
    if (!details) return Promise.resolve();
    this.awaitedEventEmitter.off(details.type as any, details.listenFn);
    return Promise.resolve();
  }

  public recordOutput(...changes: IOutputChangeRecord[]): Promise<void> {
    for (const change of changes) {
      this.db.output.insert(change);
    }
    this.emit('output', { changes });
    return Promise.resolve();
  }

  public pauseCommands(): Promise<void> {
    this.commands.pause();
    return Promise.resolve();
  }

  public resumeCommands(): Promise<void> {
    this.commands.resume();
    return Promise.resolve();
  }

  /** The session's browser context. Throws for a browserless session or one whose browser is not open. */
  public requireBrowserContext(): BrowserContext {
    if (!this.browserContext) {
      throw new Error(
        this.mode === 'browserless'
          ? 'A browserless session has no browser.'
          : "This session's browser is not open.",
      );
    }
    return this.browserContext;
  }

  protected assignId(sessionId?: string): string {
    if (sessionId) {
      if (Session.byId[sessionId]) {
        throw new Error('The pre-provided sessionId is already in use.');
      }
      // make sure this is a valid sessionId
      assertValidSessionId(sessionId);
    }
    sessionId ??= nanoid();
    const owned = Session.owned.get(this.core) ?? new Set<Session>();
    owned.add(this);
    Session.owned.set(this.core, owned);
    Session.byId[sessionId] = this;
    return sessionId;
  }

  protected activateAgent(options: ISessionCreateOptions): void {
    const providedOptions = { ...options };
    // set default script instance if not provided
    options.scriptInvocationMeta ??= {
      version,
      productId: 'Hero',
      workingDirectory: process.cwd(),
      entrypoint: Callsite.getEntrypoint(),
    };
    // add env vars
    // an explicit showChrome or displayMode wins over the environment's ULX_DISPLAY_MODE
    if (options.showChrome === undefined) options.displayMode ??= env.displayMode;
    options.showChrome ??= env.showChrome;
    options.noChromeSandbox ??= env.noChromeSandbox;
    options.disableGpu ??= env.disableGpu;
    options.disableMitm ??= env.disableMitm;
    // another CDP client only sees Chrome's default context, so the session must live there (#55)
    if (options.allowExternalDriver) options.disableIncognito = true;

    Session.events.emit('new', { session: this });

    // if no settings for chrome visibility, default to headless. showChrome is the same as "headed".
    if (options.displayMode === 'headed') options.showChrome ??= true;
    options.showChrome ??= false;
    options.showChromeInteractions ??= options.showChrome;

    const { userProfile, userAgent } = options;
    // a userAgent that isn't the profile's own replaces it (eg, to update the browser version)
    const isProfileUserAgent =
      !userAgent ||
      userAgent === userProfile?.userAgentString ||
      userAgent === userProfile?.userAgent?.string;
    const customEmulatorConfig: IEmulatorOptions = {
      userAgentSelector: userAgent ?? userProfile?.userAgentString,
    };

    if (userProfile) {
      options.locale ??= userProfile.locale;
      options.timezoneId ??= userProfile.timezoneId;
      options.geolocation ??= userProfile.geolocation;
      options.viewport ??= userProfile.deviceProfile?.viewport;
    }

    this.agent = this.core.pool.createAgent({
      options,
      // a client's browserEngine passed assertNoLaunchOptions only from a trusted client or with the operator's switch
      browserEngine: (options as { browserEngine?: IBrowserEngine }).browserEngine,
      customEmulatorConfig,
      logger: this.logger,
      deviceProfile: userProfile?.deviceProfile,
      id: this.id,
      commandMarker: this.commands,
      userAgentOption: isProfileUserAgent ? userProfile?.userAgent : undefined,
      plugins: options.unblockedPlugins,
      pluginConfigs: options.pluginConfigs,
    });

    this.plugins = new CorePlugins(
      this.agent,
      {
        corePluginPaths: options.corePluginPaths,
        dependencyMap: options.dependencyMap,
        getSessionSummary: this.getSummary.bind(this),
        pluginConfigs: options.pluginConfigs,
        dataDir: this.core.dataDir,
      },
      this.core.corePluginsById,
    );

    // should come after plugins can initiate
    this.recordSession(providedOptions);

    this.commandRecorder = new CommandRecorder(this, this, undefined, undefined, [
      this.setSnippet,
      this.getSnippets,
      this.getDetachedElements,
      this.getDetachedResources,
      this.getCollectedAssetNames,
      this.close,
      this.flush,
      this.exportUserProfile,
      this.newTab,
      this.getTabs,
      this.getHeroMeta,
      this.getCdpEndpoint,
      this.request,
      this.addRemoteEventListener,
      this.removeRemoteEventListener,
      this.pauseCommands,
      this.resumeCommands,
    ]);
  }

  private async willClose(): Promise<void> {
    const willCloseEvent: { waitForPromise?: Promise<any> } = {};
    this.emit('will-close', willCloseEvent);
    await willCloseEvent.waitForPromise;
  }

  private async keepAlive(): Promise<{ didKeepAlive: boolean; message?: string }> {
    await this.willClose();
    const result = {
      didKeepAlive: true,
      message: `This session has the "sessionKeepAlive" variable active. Your Chrome session will remain open until you terminate this Hero instance.`,
    };
    for (const tab of this.tabsById.values()) {
      await tab.flushDomChanges();
    }
    // give listeners a chance to modify message before publishing to clients
    this.emit('kept-alive', result);
    return result;
  }

  private async resume(options: ISessionCreateOptions, isTrustedClient: boolean): Promise<void> {
    // the same checks as the options of a new session
    assertNoLaunchOptions(options, isTrustedClient);
    if (options.sessionDbDirectory) {
      options.sessionDbDirectory = this.core.resolveSessionDbDirectory(options.sessionDbDirectory);
    }
    if (options.resumeSessionStartLocation === 'sessionStart') {
      await this.resetStorage();
      // create a new tab
    }
    // the browser is already running, so the options it was launched with keep their values
    normalizeBooleanOptions(options);
    const resumeOptions: Record<string, unknown> = { ...definedOptions(options) };
    for (const key of launchOptionKeys) delete resumeOptions[key];
    for (const key of ['blockedResourceTypes', 'blockedResourceUrls', 'interceptedResources']) {
      if (resumeOptions[key] === undefined) delete resumeOptions[key];
    }
    Object.assign(this.options, resumeOptions);
    for (const tab of this.tabsById.values()) {
      if (tab.isClosing) continue;
      if (options.blockedResourceTypes)
        await tab.setBlockedResourceTypes(options.blockedResourceTypes);
      if (options.blockedResourceUrls) tab.setBlockedResourceUrls(options.blockedResourceUrls);
      if (options.interceptedResources) tab.setInterceptedResources(options.interceptedResources);
    }
    this.commands.presetMeta = null;
    this.emit('resumed');
  }

  private releaseUnstartedSession(): void {
    Session.owned.get(this.core)?.delete(this);
    delete Session.byId[this.id];
    if (this.logSubscriptionId !== undefined) LogEvents.unsubscribe(this.logSubscriptionId);
    loggerSessionIdNames.delete(this.id);
    void this.agent?.close()?.catch(() => null);
    if (this.db) {
      void this.sessionRegistry
        .close(this.id, this.options.sessionPersistence === false, this.db.path)
        .catch(() => null);
    }
  }

  private cleanup(): void {
    // release what the closed session holds; nothing reads these after close
    this.agent = null as unknown as Agent;
    this.commandRecorder = null as unknown as CommandRecorder;
    this.browserContext = undefined;
    this.plugins = null as unknown as CorePlugins;
    this.commands = null as unknown as Commands;
    this.core = null as unknown as Core;
  }

  private onResource(event: BrowserContext['resources']['EventTypes']['change']): void {
    this.db.resources.insert(
      event.tabId,
      event.resource,
      event.postData,
      event.body,
      event.requestProcessingDetails,
      event.error,
    );
    // don't broadcast intercepted resources
    if (
      (event.type === 'mitm-response' || event.type === 'browser-loaded') &&
      !event.requestProcessingDetails.wasIntercepted
    ) {
      const tab = event.tabId ? this.tabsById.get(event.tabId) : undefined;
      tab?.emit('resource', event.resource);
    }
  }

  private onWebsocketMessage(
    event: BrowserContext['websocketMessages']['EventTypes']['new'],
  ): void {
    this.db.websocketMessages.insert(event.lastCommandId, event.message);
  }

  private onCookieChange(event: BrowserContext['resources']['EventTypes']['cookie-change']): void {
    this.db.storageChanges.insert(event.tabId, event.frameId, {
      type: 'cookie' as any,
      action: event.action as any,
      securityOrigin: event.url.origin,
      key: event.cookie?.name,
      value: event.cookie?.value,
      meta: event.cookie,
      timestamp: event.timestamp,
    });
  }

  private onResourceNeedsMerge(event: BrowserContext['resources']['EventTypes']['merge']): void {
    this.db.resources.mergeWithExisting(
      event.resourceId,
      event.existingResource,
      event.newResourceDetails,
      event.requestProcessingDetails,
      event.error,
    );
  }

  private onBrowserLoadedResource(
    event: BrowserContext['resources']['EventTypes']['browser-loaded'],
  ): void {
    this.db.resources.updateReceivedTime(event.resourceId, event.browserLoadedTime);
  }

  private onBrowserRequestedResource(
    event: BrowserContext['resources']['EventTypes']['browser-requested'],
  ): void {
    this.db.resources.updateBrowserRequestId(event.resourceId, event);
  }

  private onDevtoolsMessage(event: DevtoolsSessionLogger['EventTypes']['devtools-message']): void {
    this.db.devtoolsMessages.insert(event);
  }

  private listenForNetworkEvents(): void {
    const requestSession = this.agent.mitmRequestSession;
    requestSession.bypassResourceRegistrationForHost = this.bypassResourceRegistrationForHost;
    this.events.on(requestSession, 'resource-state', this.onResourceStates.bind(this));
    this.events.on(requestSession, 'socket-close', this.onSocketClose.bind(this));
    this.events.on(requestSession, 'socket-connect', this.onSocketConnect.bind(this));
  }

  private onResourceStates(event: IResourceStateChangeEvent): void {
    if (this.mode !== 'browserless' && !this.browserContext?.resources.isCollecting) return;
    this.db.resourceStates.insert(event.context.id, event.context.stateChanges);
  }

  private onSocketClose(event: ISocketEvent): void {
    this.recordSocket(event);
  }

  private onSocketConnect(event: ISocketEvent): void {
    this.recordSocket(event);
  }

  private recordSocket(event: ISocketEvent): void {
    if (this.mode !== 'browserless' && !this.browserContext?.resources.isCollecting) return;
    this.db.sockets.insert({
      id: event.socket.id,
      localAddress: event.socket.localAddress,
      remoteAddress: event.socket.remoteAddress,
      dnsResolvedIp: event.socket.dnsResolvedIp,
      alpn: event.socket.alpn,
      serverName: event.socket.serverName,
      createTime: event.socket.createTime,
      dnsLookupTime: event.socket.dnsLookupTime,
      ipcConnectionTime: event.socket.ipcConnectionTime,
      connectTime: event.socket.connectTime,
      bytesRead: event.socket.socket?.bytesRead,
      bytesWritten: event.socket.socket?.bytesWritten,
      errorTime: event.socket.errorTime,
      closeTime: event.socket.closeTime,
      connectError: event.socket.connectError,
    });
  }

  private async onNewTab(
    parentTab: Tab,
    page: Page,
    openParams: { url: string; windowName: string } | undefined,
  ): Promise<Tab> {
    const tab = Tab.create(this, page, parentTab?.id, openParams);
    this.recordTab(tab, parentTab.id);
    this.registerTab(tab);

    await tab.isReady;

    parentTab.emit('child-tab-created', tab);
    return tab;
  }

  private registerTab(tab: Tab): Tab {
    const id = tab.id;
    this.tabsById.set(id, tab);
    this.events.once(tab, 'close', () => {
      this.closedTabResults.push(...(tab.challenges?.results ?? []));
      this.tabsById.delete(id);
      if (this.tabsById.size === 0 && !this.isResettingState) {
        this.emit('all-tabs-closed');
      }
    });
    tab.page.popupInitializeFn = this.onNewTab.bind(this, tab);
    this.emit('tab-created', { tab });
    return tab;
  }

  private recordLog(entry: ILogEntry): void {
    if (entry.sessionId === this.id || !entry.sessionId) {
      if (entry.action === 'Window.runCommand') entry.data = { id: entry.data.id };
      if (entry.action === 'Window.ranCommand') entry.data = null;
      this.db.sessionLogs.insert(entry);
    }
  }

  private recordTab(tab: Tab, parentTabId?: number): void {
    this.db.tabs.insert(
      tab.id,
      tab.page.id,
      tab.page.devtoolsSession.id,
      this.viewport,
      parentTabId,
    );
  }

  private getConfiguration(): IHeroMeta {
    const { viewport, locale, timezoneId, geolocation, windowNavigatorPlatform } =
      this.emulationProfile;

    const userAgentOption = this.emulationProfile.userAgentOption;
    const browserEngine = this.browserEngine;
    // the emulator plugins choose both before the session is recorded
    if (!userAgentOption || !browserEngine) {
      throw new Error('This session has no user agent option or browser engine');
    }
    const {
      string: userAgentString,
      operatingSystemCleanName: operatingSystemName,
      operatingSystemVersion: osVersion,
      uaClientHintsPlatformVersion,
      browserVersion,
      browserName,
    } = userAgentOption;

    const browserFullVersion = [
      browserVersion.major,
      browserVersion.minor,
      browserVersion.build,
      browserVersion.patch,
    ]
      .filter(x => x !== undefined)
      .join('.');

    const operatingSystemVersion = [
      osVersion.major,
      osVersion.minor,
      osVersion.build,
      osVersion.patch,
    ]
      .filter(x => x !== undefined)
      .join('.');

    return {
      sessionId: this.id,
      ...this.options,
      // with the IPs the emulator looked up
      upstreamProxyIpMask: this.emulationProfile.upstreamProxyIpMask,
      viewport,
      locale,
      timezoneId,
      geolocation,
      userAgentString,
      operatingSystemName,
      uaClientHintsPlatformVersion,
      windowNavigatorPlatform,
      operatingSystemVersion,
      browserName,
      browserFullVersion,
      renderingEngine: browserEngine.name,
      renderingEngineVersion: browserEngine.fullVersion,
    };
  }

  private recordSession(providedOptions: ISessionCreateOptions): void {
    if (!this.browserEngine) {
      let extraMessage = '.';
      if (this.options.userAgent) extraMessage = ` matching selector(${this.options.userAgent}).`;
      throw new Error(`Failed to select a browser engine${extraMessage}`);
    }

    const { sessionName: _name, scriptInvocationMeta, ...optionsToStore } = providedOptions;

    this.db.session.insert(
      this.getConfiguration(),
      this.createdTime,
      scriptInvocationMeta,
      this.emulationProfile.deviceProfile,
      // a proxy password is not stored. A script that resumes the session from its record passes it again.
      redactSessionOptions(optionsToStore),
      this.sessionTokenHash,
    );
  }

  public static async restoreOptionsFromSessionRecord(
    options: ISessionCreateOptions,
    resumeSessionId: string,
    core: Core,
  ): Promise<ISessionCreateOptions> {
    // if session not active, re-create
    let db: SessionDb | undefined;
    try {
      const dbPath = Session.getDbPath(resumeSessionId, core, options.sessionDbDirectory);
      db = await acquireReader(core.sessionRegistry, resumeSessionId, dbPath);
    } catch {
      // not found
    }
    if (!db) {
      const data = [
        ''.padEnd(50, '-'),
        `------HERO SESSION ID`.padEnd(50, '-'),
        `------${core.dataDir}`.padEnd(50, '-'),
        `------${resumeSessionId ?? ''}`.padEnd(50, '-'),
        ''.padEnd(50, '-'),
      ].join('\n');

      throw new Error(
        `You're trying to resume a Hero session that could not be located.
${data}`,
      );
    }

    let record;
    try {
      record = db.session.get();
    } finally {
      await core.sessionRegistry.release?.(db);
    }
    if (!record) {
      throw new Error(`The stored Hero session "${resumeSessionId}" has no session record.`);
    }
    // The record supplies defaults. Never reuse the source id for a new session.
    const supplied = definedOptions(options);
    Object.assign(
      options,
      record.createSessionOptions,
      {
        userAgent: record.userAgentString,
        locale: record.locale,
        timezoneId: record.timezoneId,
        viewport: record.viewport,
      },
      supplied,
    );
    if (supplied.sessionId === undefined) delete options.sessionId;

    options.userProfile ??= {};
    options.userProfile.deviceProfile ??= record.deviceProfile;
    return options;
  }

  /**
   * Creates or resumes a session. isTrustedClient: the client is the program that runs Core, so it may choose how
   * Chrome launches (see ConnectionToHeroClient.isTrusted). sessionToken: the token of a session this call creates. The
   * connection makes it first, so it knows it if the session fails.
   */
  public static async create(
    options: ISessionCreateOptions,
    core: Core,
    isTrustedClient = false,
    sessionToken?: string,
    signal?: AbortSignal,
  ): Promise<{ session: Session; tab: Tab | null; isSessionResume: boolean }> {
    signal?.throwIfAborted();
    let session: Session | undefined;
    let tab: Tab | null = null;
    let isSessionResume = false;

    // tokens are checked by the connection before a session is created. Never store or log them.
    delete options.sessionToken;
    delete options.resumeSessionToken;
    delete options.replaySessionToken;

    // try to resume session. Modify options to match if not active.
    const { resumeSessionId, resumeSessionStartLocation } = options;
    if (resumeSessionId) {
      if (resumeSessionStartLocation !== 'sessionStart') {
        session = Session.get(resumeSessionId);
        if (session) {
          if (session.isClosing) throw new Error('Session is closing');
          await session.resume(options, isTrustedClient);
          if (session.isClosing) throw new Error('Session is closing');
          tab = session.getLastActiveTab();
          isSessionResume = true;
          session.logger.info('Continuing session', { options: redactSessionOptions(options) });
        }
      }
      if (!session) {
        await Session.restoreOptionsFromSessionRecord(options, resumeSessionId, core);
      }
    }

    let createdSession: Session | undefined;
    try {
      if (!session) {
        await core.start();
        signal?.throwIfAborted();
        session = new Session(options, core, isTrustedClient, sessionToken);
        createdSession = session;

        // A queued agent releases its admission waiter on close. Only a newly
        // allocated agent belongs to this creation attempt.
        const agent = session.agent;
        const cancel = (): void => {
          void agent.close().catch(() => null);
        };
        signal?.addEventListener('abort', cancel, { once: true });
        try {
          if (signal?.aborted) cancel();
          signal?.throwIfAborted();
          await session.openBrowser();
          signal?.throwIfAborted();
        } finally {
          signal?.removeEventListener('abort', cancel);
        }
      }
      tab ??= await session.createTab();
    } catch (error) {
      // roll back a session this call created: release its id, pool slot, browser context, database and logs
      await createdSession?.close(true).catch(() => null);
      throw error;
    }

    if (resumeSessionId) {
      if (resumeSessionStartLocation === 'sessionStart' && session.id !== resumeSessionId) {
        const newId = session.id;

        const resumed = Session.get(resumeSessionId);
        // Bind the new session close to the original one if it's still open
        if (resumed) {
          resumed.logger.info('Session resumed from start.', {
            options: redactSessionOptions(options),
          });
          resumed.events.once(resumed, 'closed', () => Session.get(newId)?.close(true));
        }
      }
      // Broadcast new event kept-alive to the original session
      if (!session.forwardedKeepAliveIds.has(resumeSessionId)) {
        session.forwardedKeepAliveIds.add(resumeSessionId);
        session.events.on(session, 'kept-alive', () => {
          const resumed = Session.get(resumeSessionId);
          if (resumed) {
            resumed.awaitedEventEmitter.emit('rerun-kept-alive');
          }
        });
      }
    }

    return { session, tab, isSessionResume };
  }

  /**
   * The path of a session's database: in a client-provided sessionDbDirectory (resolved as the constructor does), or
   * in Core's default directory.
   */
  public static getDbPath(sessionId: string, core: Core, sessionDbDirectory?: string): string {
    assertValidSessionId(sessionId);
    const directory = sessionDbDirectory
      ? core.resolveSessionDbDirectory(sessionDbDirectory)
      : core.sessionRegistry.defaultDir;
    return Path.resolve(directory, `${sessionId}.db`);
  }

  /**
   * Finds the session whose database is at dbPath, open or stored, and returns its sessionTokenHash and whether the
   * database has a session record. Returns null if there is no database at dbPath.
   */
  public static async findSessionTokenHash(
    sessionId: string,
    dbPath: string,
    core: Core,
  ): Promise<{ sessionTokenHash?: string; isRecorded: boolean } | null> {
    const live = Session.get(sessionId);
    if (live?.db.path === dbPath) {
      return { sessionTokenHash: live.sessionTokenHash, isRecorded: true };
    }

    let db: SessionDb;
    try {
      db = await acquireReader(core.sessionRegistry, sessionId, dbPath);
    } catch {
      return null;
    }
    try {
      const record = db.session.get();
      return { sessionTokenHash: record?.sessionTokenHash, isRecorded: !!record };
    } finally {
      await core.sessionRegistry.release?.(db);
    }
  }

  public static get(sessionId: string | undefined): Session | undefined {
    if (!sessionId) return undefined;
    return this.byId[sessionId];
  }

  public static getTab(meta: ISessionMeta): Tab | undefined {
    if (!meta) return undefined;
    const session = this.get(meta.sessionId);
    if (!session || meta.tabId === undefined) return undefined;
    return session.tabsById.get(meta.tabId);
  }

  public static hasKeepAliveSessions(): boolean {
    for (const session of Object.values(this.byId)) {
      if (session.options.sessionKeepAlive) return true;
    }
    return false;
  }

  public static sessionsWithBrowserId(browserId: string): Session[] {
    return Object.values(this.byId).filter(x => x.browserContext?.browserId === browserId);
  }
}

import { assert } from '@stag-org/commons/lib/utils';
import IBrowserContext, {
  IBrowserContextEvents,
} from '@stag-org/unblocked-specification/agent/browser/IBrowserContext';
import { ICookie } from '@stag-org/unblocked-specification/agent/net/ICookie';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import { nanoid } from 'nanoid';
import { URL } from 'url';
import Protocol from 'devtools-protocol';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import ProtocolMapping from 'devtools-protocol/types/protocol-mapping';
import {
  IBrowserContextHooks,
  IInteractHooks,
} from '@stag-org/unblocked-specification/agent/hooks/IHooks';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import IDomStorage from '@stag-org/unblocked-specification/agent/browser/IDomStorage';
import Log from '@stag-org/commons/lib/Logger';
import IProxyConnectionOptions from '../interfaces/IProxyConnectionOptions';
import ICommandMarker from '../interfaces/ICommandMarker';
import Page, { IPageCreateOptions } from './Page';
import { Worker } from './Worker';
import Browser from './Browser';
import DevtoolsSession from './DevtoolsSession';
import Resources from './Resources';
import WebsocketMessages from './WebsocketMessages';
import { DefaultCommandMarker } from './DefaultCommandMarker';
import DevtoolsSessionLogger from './DevtoolsSessionLogger';
import FrameOutOfProcess from './FrameOutOfProcess';
import CookieParam = Protocol.Network.CookieParam;
import TargetInfo = Protocol.Target.TargetInfo;
import CreateBrowserContextRequest = Protocol.Target.CreateBrowserContextRequest;

const { log } = Log(module);

export interface IBrowserContextCreateOptions {
  logger?: IBoundLog;
  proxy?: IProxyConnectionOptions | null;
  hooks?: IBrowserContextHooks & IInteractHooks;
  isIncognito?: boolean;
  commandMarker?: ICommandMarker;
  secretKey?: string;
}

export default class BrowserContext
  extends TypedEventEmitter<IBrowserContextEvents>
  implements IBrowserContext
{
  public logger: IBoundLog;
  public lastOpenedPage?: Page;

  public resources: Resources;
  public websocketMessages: WebsocketMessages;
  public workersById = new Map<string, Worker>();
  public pagesById = new Map<string, Page>();
  public pagesByTabId = new Map<number, Page>();
  public targetsById = new Map<string, TargetInfo>();
  public devtoolsSessionsById = new Map<string, DevtoolsSession>();
  public devtoolsSessionLogger?: DevtoolsSessionLogger;
  public proxy?: IProxyConnectionOptions | null;
  public domStorage?: IDomStorage;
  // set by open() for an incognito context; the default context gets it from its first target's info
  public id?: string;
  // A reported identity does not grant ownership of the default context.
  public reportedId?: string;
  public hooks: IBrowserContextHooks & IInteractHooks = {};

  public readonly browser: Browser;
  public get browserId(): string {
    return this.browser.id;
  }

  public isIncognito = true;

  public readonly idTracker = {
    navigationId: 0,
    tabId: 0,
    frameId: 0,
  };

  public readonly secretKey: string;
  public commandMarker: ICommandMarker;

  private attachedTargetIds = new Set<string>();
  private readonly pageHooks = new Map<string, IBrowserContextHooks>();
  private pageOptionsByTargetId = new Map<string, IPageCreateOptions | undefined>();
  private readonly createdTargetIds = new Set<string>();
  private creatingTargetPromises: Promise<void>[] = [];
  private waitForPageAttachedById = new Map<string, Resolvable<Page>>();

  private isClosing?: Promise<void>;

  private readonly events = new EventSubscriber();

  constructor(browser: Browser, isIncognito: boolean, options?: IBrowserContextCreateOptions) {
    super();
    this.browser = browser;
    this.proxy = options?.proxy;
    this.isIncognito = isIncognito;
    this.logger = options?.logger ?? log;
    this.hooks = options?.hooks ?? {};
    // main-world callbacks are matched on it, so every context needs one
    this.secretKey = options?.secretKey ?? nanoid();
    this.commandMarker = options?.commandMarker ?? new DefaultCommandMarker(this);
    this.resources = new Resources(this);
    this.websocketMessages = new WebsocketMessages(this.logger);
    const devtoolsSessionLogger = new DevtoolsSessionLogger(this);
    this.devtoolsSessionLogger = devtoolsSessionLogger;
    devtoolsSessionLogger.subscribeToDevtoolsMessages(this.browser.devtoolsSession, {
      sessionType: 'browser',
    });
  }

  public async open(): Promise<void> {
    if (!this.isIncognito) return;

    const createContextOptions: CreateBrowserContextRequest = {
      disposeOnDetach: true,
    };
    if (this.proxy?.address) {
      createContextOptions.proxyBypassList = '<-loopback>';
      createContextOptions.proxyServer = this.proxy.address;
    }

    // Creates a new incognito browser context. This won't share cookies/cache with other browser contexts.
    const { browserContextId } = await this.browser.devtoolsSession.send(
      'Target.createBrowserContext',
      createContextOptions,
      this,
    );
    this.id = browserContextId;
    this.logger = this.logger.createChild(module, {
      browserContextId,
    });
  }

  async newPage(options?: IPageCreateOptions): Promise<Page> {
    if (this.isClosing) throw new CanceledPromiseError('BrowserContext shutting down');
    const createTargetPromise = new Resolvable<void>();
    this.creatingTargetPromises.push(createTargetPromise.promise);

    let targetId: string;
    try {
      ({ targetId } = await this.sendWithBrowserDevtoolsSession('Target.createTarget', {
        url: 'about:blank',
        browserContextId: this.id,
        background: options ? true : undefined,
        // On Hero's virtual display, each page gets its own window: a page in a background tab is
        // hidden (no painting, throttled), where headless Chrome treats every page as visible.
        newWindow: this.browser.engine.isVirtualDisplay ? true : undefined,
      }));
      this.createdTargetIds.add(targetId);
      if (!this.id && !this.reportedId) {
        const { targetInfo } = await this.sendWithBrowserDevtoolsSession('Target.getTargetInfo', {
          targetId,
        });
        this.reportedId = targetInfo.browserContextId;
        this.targetsById.set(targetId, targetInfo);
      }
      this.pageOptionsByTargetId.set(targetId, options);

      await this.attachToTarget(targetId);
    } finally {
      // settle it when creation fails too: every page that attaches waits for the pending creations
      createTargetPromise.resolve();
      const idx = this.creatingTargetPromises.indexOf(createTargetPromise.promise);
      if (idx >= 0) void this.creatingTargetPromises.splice(idx, 1);
    }

    // close may have already canceled all waiters while attachToTarget was in flight.
    if (this.isClosing) throw new CanceledPromiseError('BrowserContext shutting down');
    let page = this.pagesById.get(targetId);
    if (!page) {
      const pageAttachedPromise = new Resolvable<Page>(
        60e3,
        'Error creating page. Timed-out waiting to attach',
      );
      this.waitForPageAttachedById.set(targetId, pageAttachedPromise);
      try {
        page = await pageAttachedPromise.promise;
      } finally {
        this.waitForPageAttachedById.delete(targetId);
      }
    }

    await page.isReady;
    if (page.isClosed) throw new Error('Page has been closed.');
    return page;
  }

  addPageInitializationOptions(
    optionsByTargetId: {
      [targetId: string]: IPageCreateOptions;
    },
    hooks?: IBrowserContextHooks,
  ): void {
    for (const [targetId, options] of Object.entries(optionsByTargetId)) {
      if (hooks) this.pageHooks.set(targetId, hooks);
      this.pageOptionsByTargetId.set(targetId, options);
    }
  }

  trackPage(page: Page): void {
    this.pagesById.set(page.id, page);
    this.pagesByTabId.set(page.tabId, page);
  }

  initializePage(page: Page): Promise<any> {
    if (page.runPageScripts === false) return Promise.resolve();

    return (this.pageHooks.get(page.targetId) ?? this.hooks).onNewPage?.(page) ?? Promise.resolve();
  }

  initializeOutOfProcessIframe(frame: FrameOutOfProcess): Promise<any> {
    if (frame.page.runPageScripts === false) return Promise.resolve();

    return (
      (this.pageHooks.get(frame.page.targetId) ?? this.hooks).onNewFrameProcess?.(frame.frame) ??
      Promise.resolve()
    );
  }

  onIframeAttached(devtoolsSession: DevtoolsSession, targetInfo: TargetInfo, pageId: string): void {
    const page = this.pagesById.get(pageId);
    if (!page) return;

    this.devtoolsSessionLogger?.subscribeToDevtoolsMessages(devtoolsSession, {
      sessionType: 'iframe',
      pageTargetId: pageId,
      iframeTargetId: targetInfo.targetId,
    });
  }

  async onPageAttached(devtoolsSession: DevtoolsSession, targetInfo: TargetInfo): Promise<Page> {
    this.attachedTargetIds.add(targetInfo.targetId);
    this.targetsById.set(targetInfo.targetId, targetInfo);
    await Promise.all(this.creatingTargetPromises);
    if (
      this.isClosing ||
      !this.attachedTargetIds.has(targetInfo.targetId) ||
      !devtoolsSession.isConnected()
    ) {
      const error = new CanceledPromiseError('Page closed before attachment');
      this.waitForPageAttachedById.get(targetInfo.targetId)?.reject(error, true);
      throw error;
    }
    const existingPage = this.pagesById.get(targetInfo.targetId);
    if (existingPage) return existingPage;

    this.devtoolsSessionLogger?.subscribeToDevtoolsMessages(devtoolsSession, {
      sessionType: 'page',
      pageTargetId: targetInfo.targetId,
    });

    const pageOptions = this.pageOptionsByTargetId.get(targetInfo.targetId);

    let opener = targetInfo.openerId ? this.pagesById.get(targetInfo.openerId) || null : null;
    if (pageOptions?.triggerPopupOnPageId) {
      opener = this.pagesById.get(pageOptions.triggerPopupOnPageId) ?? null;
    }
    // make the first page the active page
    if (!opener && !this.createdTargetIds.has(targetInfo.targetId)) {
      opener = this.pagesById.values().next().value ?? null;
    }

    const page = new Page(
      devtoolsSession,
      targetInfo.targetId,
      this,
      this.logger,
      opener,
      pageOptions,
    );
    this.lastOpenedPage = page;
    this.waitForPageAttachedById.get(page.targetId)?.resolve(page);
    try {
      await page.isReady;
    } catch (error) {
      // An unsuccessful initialization must not leave a tab in the page indexes.
      // Only close remote targets created by this context.
      if (this.pagesById.get(page.targetId) === page) {
        const owned = this.createdTargetIds.delete(page.targetId);
        this.pageOptionsByTargetId.delete(page.targetId);
        if (this.lastOpenedPage === page) this.lastOpenedPage = opener ?? undefined;
        this.onTargetDetached(page.targetId);
        if (owned) {
          await this.sendWithBrowserDevtoolsSession('Target.closeTarget', {
            targetId: page.targetId,
          }).catch(() => null);
        }
      }
      throw error;
    }
    this.emit('page', { page });
    return page;
  }

  onTargetDetached(targetId: string): void {
    this.attachedTargetIds.delete(targetId);
    this.targetsById.delete(targetId);
    this.createdTargetIds.delete(targetId);
    this.pageOptionsByTargetId.delete(targetId);
    this.pageHooks.delete(targetId);
    this.onPageTargetGone(targetId);

    const devtoolsSession = this.devtoolsSessionsById.get(targetId);
    if (devtoolsSession) {
      this.devtoolsSessionsById.delete(targetId);
      this.onDevtoolsPanelDetached(devtoolsSession);
    }
  }

  onDevtoolsPanelAttached(devtoolsSession: DevtoolsSession, targetInfo: TargetInfo): void {
    this.targetsById.set(targetInfo.targetId, targetInfo);
    this.devtoolsSessionsById.set(targetInfo.targetId, devtoolsSession);
    this.hooks.onDevtoolsPanelAttached?.(devtoolsSession, targetInfo).catch(() => null);
  }

  onDevtoolsPanelDetached(devtoolsSession: DevtoolsSession): void {
    this.hooks.onDevtoolsPanelDetached?.(devtoolsSession).catch(() => null);
  }

  async onSharedWorkerAttached(
    devtoolsSession: DevtoolsSession,
    targetInfo: TargetInfo,
    waitingForDebugger?: boolean,
  ): Promise<void> {
    const page =
      [...this.pagesById.values()].find(x => !x.isClosed) ?? this.pagesById.values().next().value;
    if (!page) throw new Error(`No page to attach shared worker ${targetInfo.targetId} to`);

    await page.onWorkerAttached(devtoolsSession, targetInfo, waitingForDebugger);
  }

  beforeWorkerAttached(
    devtoolsSession: DevtoolsSession,
    workerTargetId: string,
    pageTargetId: string,
  ): void {
    this.devtoolsSessionLogger?.subscribeToDevtoolsMessages(devtoolsSession, {
      sessionType: 'worker' as const,
      pageTargetId,
      workerTargetId,
    });
  }

  onWorkerAttached(worker: Worker): void {
    this.workersById.set(worker.id, worker);
    this.events.once(worker, 'close', () => {
      if (this.workersById.get(worker.id) === worker) this.workersById.delete(worker.id);
    });
    this.emit('worker', { worker });
  }

  targetDestroyed(targetId: string): void {
    // Chrome may deliver destruction and detachment in either order or omit one.
    this.onTargetDetached(targetId);
  }

  targetKilled(targetId: string, errorCode: number): void {
    const page = this.pagesById.get(targetId);
    if (!page) return;
    try {
      page.onTargetKilled(errorCode);
    } finally {
      this.onTargetDetached(targetId);
    }
  }

  async attachToTarget(targetId: string): Promise<void> {
    // chrome 80 still needs you to manually attach
    if (!this.attachedTargetIds.has(targetId)) {
      await this.sendWithBrowserDevtoolsSession('Target.attachToTarget', {
        targetId,
        flatten: true,
      });
    }
  }

  async close(): Promise<void> {
    if (this.isClosing) return this.isClosing;
    const resolvable = new Resolvable<void>();
    this.isClosing = resolvable.promise;
    const logId = this.logger.info('BrowserContext.Closing');
    try {
      try {
        for (const waitingPage of this.waitForPageAttachedById.values()) {
          waitingPage.reject(new CanceledPromiseError('BrowserContext shutting down'), true);
        }
        if (this.browser.devtoolsSession.isConnected()) {
          await Promise.all([...this.pagesById.values()].map(x => x.close()));
          // can only close with id
          if (this.id) {
            // give it a second, but don't hang here
            await Promise.race([
              this.sendWithBrowserDevtoolsSession('Target.disposeBrowserContext', {
                browserContextId: this.id,
              }).catch(err => {
                if (err instanceof CanceledPromiseError) return;
                throw err;
              }),
              new Promise(resolve => setTimeout(resolve, 2e3)),
            ]);
          }
        }
      } finally {
        [...this.pagesById.values()].map(x => x.didClose());
        this.websocketMessages.cleanup();
        this.resources.cleanup();
        this.events.close();
        this.emit('close');
        this.devtoolsSessionLogger?.close();
        this.removeAllListeners();
        this.cleanup();
        this.logger.stats('BrowserContext.Closed', { parentLogId: logId });
      }
    } finally {
      resolvable.resolve();
    }
    return this.isClosing;
  }

  async getCookies(url?: URL): Promise<ICookie[]> {
    const { cookies } = await this.sendWithBrowserDevtoolsSession('Storage.getCookies', {
      browserContextId: this.id,
    });
    return cookies
      .map(c => {
        return <ICookie>{
          name: c.name,
          value: c.value,
          secure: c.secure,
          sameSite: c.sameSite,
          partitionKey: c.partitionKey,
          partitionKeyOpaque: c.partitionKeyOpaque,
          sameParty: (c as any).sameParty,
          expires: c.expires === -1 ? undefined : new Date(c.expires * 1000).toISOString(),
          httpOnly: c.httpOnly,
          path: c.path,
          domain: c.domain,
        };
      })
      .filter(c => {
        if (!url) return true;

        const domain = c.domain ?? '';
        if (!matchesCookieHost(url.hostname, domain)) return false;
        const path = c.path || '/';
        if (
          url.pathname !== path &&
          !url.pathname.startsWith(path.endsWith('/') ? path : path + '/')
        )
          return false;
        if (
          c.secure &&
          url.protocol !== 'https:' &&
          !(url.protocol === 'http:' && url.hostname === 'localhost')
        )
          return false;
        return true;
      });
  }

  async addCookies(
    cookies: (Omit<ICookie, 'expires'> & { expires?: string | Date | number })[],
    origins?: string[],
  ): Promise<void> {
    const originUrls = (origins ?? []).map(x => new URL(x));
    const parsedCookies: CookieParam[] = [];
    for (const cookie of cookies) {
      assert(typeof cookie.name === 'string', 'Cookie should have a name');
      assert(!cookie.partitionKeyOpaque, 'Cannot restore an opaque cookie partition');
      assert(cookie.value !== undefined && cookie.value !== null, 'Cookie should have a value');
      assert(cookie.domain || cookie.url, 'Cookie should have a domain or url');

      let expires: string | number | Date | undefined = cookie.expires ?? -1;
      if (expires && typeof expires === 'string') {
        if (expires === '-1') {
          expires = undefined;
        } else if (expires.match(/^[.\d]+$/)) {
          expires = parseFloat(expires);
          if (expires > 1e10) expires /= 1e3;
        } else {
          expires = new Date(expires).getTime() / 1e3;
        }
      } else if (expires && expires instanceof Date) {
        expires = expires.getTime() / 1e3;
      }

      if (typeof cookie.expires === 'number' && cookie.expires > 1e10)
        expires = cookie.expires / 1e3;
      // CDP originally typed partition keys as strings. Modern browsers
      // return an object which must round-trip without dropping the partition.
      const cookieToSend = {
        ...cookie,
        expires: expires as number,
      } as CookieParam;

      const domain = cookie.domain;
      // (the assert above means a cookie without a url has a domain)
      if (!cookieToSend.url && domain) {
        cookieToSend.url = `http${cookie.secure ? 's' : ''}://${domain.replace(/^\./, '')}${cookie.path || '/'}`;
        const match = originUrls.find(x => {
          return (
            matchesCookieHost(x.hostname, domain) && (!cookie.secure || x.protocol === 'https:')
          );
        });
        if (match) cookieToSend.url = match.href;
      }

      // chrome won't allow same site not for non-secure cookies
      if (
        cookie.secure === undefined &&
        cookieToSend.url?.startsWith('https:') &&
        cookie.sameSite === 'None'
      )
        cookieToSend.secure = true;
      if (!cookieToSend.secure && cookie.sameSite === 'None') {
        delete cookieToSend.sameSite;
      }

      parsedCookies.push(cookieToSend);
    }
    await this.sendWithBrowserDevtoolsSession('Storage.setCookies', {
      cookies: parsedCookies,
      browserContextId: this.id,
    });
  }

  private sendWithBrowserDevtoolsSession<T extends keyof ProtocolMapping.Commands>(
    method: T,
    params: ProtocolMapping.Commands[T]['paramsType'][0] = {},
  ): Promise<ProtocolMapping.Commands[T]['returnType']> {
    return this.browser.devtoolsSession.send(method, params, this);
  }

  private cleanup(): void {
    this.devtoolsSessionLogger = undefined;
    this.workersById.clear();
    this.pagesById.clear();
    this.pagesByTabId.clear();
    this.lastOpenedPage = undefined;
    this.createdTargetIds.clear();
    this.pageOptionsByTargetId.clear();
    this.pageHooks.clear();
    this.attachedTargetIds.clear();
    this.targetsById.clear();
    this.devtoolsSessionsById.clear();
    this.waitForPageAttachedById.clear();
    this.creatingTargetPromises.length = 0;
    // release the marker (it can hold the session's command history); nothing reads it after close
    this.commandMarker = null as unknown as ICommandMarker;
  }

  private onPageTargetGone(targetId: string): void {
    const page = this.pagesById.get(targetId);
    if (!page) return;
    this.pagesById.delete(targetId);
    this.pagesByTabId.delete(page.tabId);
    if (this.lastOpenedPage === page) {
      this.lastOpenedPage = undefined;
      for (const candidate of this.pagesById.values()) {
        if (!candidate.isClosed) this.lastOpenedPage = candidate;
      }
    }
    if (!page.isClosed) page.didClose();
    if (this.pagesById.size === 0) {
      this.emit('all-pages-closed');
    }
  }
}

function matchesCookieHost(host: string, domain: string): boolean {
  domain = domain.toLowerCase();
  if (!domain.startsWith('.')) return host === domain;
  return host === domain.slice(1) || host.endsWith(domain);
}

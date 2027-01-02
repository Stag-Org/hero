import Resolvable from '@stag-org/commons/lib/Resolvable';
import { EventEmitter } from 'events';
import ISessionMeta, { ITabSessionMeta } from '@stag-org/hero-interfaces/ISessionMeta';
import { IJsPath } from '@stag-org/js-path';
import { loggerSessionIdNames } from '@stag-org/commons/lib/Logger';
import IHeroMeta from '@stag-org/hero-interfaces/IHeroMeta';
import addGlobalInstance from '@stag-org/commons/lib/addGlobalInstance';
import ISessionCreateOptions from '@stag-org/hero-interfaces/ISessionCreateOptions';
import IDetachedElement from '@stag-org/hero-interfaces/IDetachedElement';
import IDataSnippet from '@stag-org/hero-interfaces/IDataSnippet';
import IDetachedResource from '@stag-org/hero-interfaces/IDetachedResource';
import { IHttpRequestInit, IHttpResponse } from '@stag-org/hero-interfaces/IHttpRequest';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import CoreCommandQueue from './CoreCommandQueue';
import CoreEventHeap from './CoreEventHeap';
import CoreTab from './CoreTab';
import IJsPathEventTarget from '../interfaces/IJsPathEventTarget';
import ConnectionToHeroCore from '../connections/ConnectionToHeroCore';
import ICommandCounter from '../interfaces/ICommandCounter';
import ICoreSession, { IOutputChangeToRecord } from '../interfaces/ICoreSession';
import CallsiteLocator from './CallsiteLocator';
import CoreKeepAlivePrompt from './CoreKeepAlivePrompt';

export default class CoreSession
  extends TypedEventEmitter<{ close: void }>
  implements IJsPathEventTarget, ICoreSession
{
  public tabsById = new Map<number, CoreTab>();
  public sessionId: string;
  // needed by another connection to resume this session or read its data
  public sessionToken: string;
  public sessionName?: string;
  public commandQueue: CoreCommandQueue;
  public eventHeap: CoreEventHeap;
  public emitter = new EventEmitter();
  public readonly mode: ISessionCreateOptions['mode'];
  public callsiteLocator: CallsiteLocator;

  public get lastCommandId(): number {
    return this.commandId;
  }

  public get nextCommandId(): number {
    this.commandId += 1;
    return this.commandId;
  }

  public get firstTab(): CoreTab {
    return [...this.tabsById.values()][0];
  }

  protected readonly meta: ISessionMeta;

  private readonly connectionToCore: ConnectionToHeroCore;
  private commandId = 0;
  private keepAlivePrompt: CoreKeepAlivePrompt | null = null;
  private isClosing = false;
  private isClosed = false;
  private closingPromise: Promise<{ didKeepAlive: boolean; message?: string }> | null = null;

  constructor(
    sessionMeta: ITabSessionMeta & { sessionToken: string; lastCommandId?: number },
    connectionToCore: ConnectionToHeroCore,
    options: ISessionCreateOptions,
    callsiteLocator: CallsiteLocator,
  ) {
    super();
    const { sessionName, mode } = options;
    this.mode = mode;
    const { sessionId, sessionToken } = sessionMeta;
    this.sessionId = sessionId;
    this.sessionToken = sessionToken;
    this.commandId = sessionMeta.lastCommandId ?? 0;
    this.sessionName = sessionName;
    this.callsiteLocator = callsiteLocator;
    this.meta = {
      sessionId,
    };
    this.connectionToCore = connectionToCore;
    if (sessionName) loggerSessionIdNames.set(sessionId, sessionName);
    this.commandQueue = new CoreCommandQueue(
      { sessionId, sessionName },
      connectionToCore,
      this as ICommandCounter,
      this.callsiteLocator,
    );
    this.eventHeap = new CoreEventHeap(
      this.meta,
      connectionToCore,
      this as ICommandCounter,
      this.callsiteLocator,
    );

    if (sessionMeta.tabId != null) this.addTab(sessionMeta);
  }

  public onEvent(
    meta: ISessionMeta,
    listenerId: string | undefined,
    eventData: any,
    lastCommandId?: number,
  ): void {
    if (lastCommandId && lastCommandId > this.commandId) {
      this.commandId = lastCommandId;
    }

    if (meta.tabId) {
      const coreTab = this.tabsById.get(meta.tabId);
      coreTab?.eventHeap?.incomingEvent(meta, listenerId, eventData);
    } else {
      this.eventHeap.incomingEvent(meta, listenerId, eventData);
    }
  }

  public request(url: string, init?: IHttpRequestInit): Promise<IHttpResponse> {
    return this.commandQueue.run('Session.request', url, init);
  }

  public getHeroMeta(): Promise<IHeroMeta> {
    return this.commandQueue.run('Session.getHeroMeta');
  }

  public getCdpEndpoint(): Promise<string> {
    return this.commandQueue.run('Session.getCdpEndpoint');
  }

  public async newTab(): Promise<CoreTab> {
    const meta = await this.commandQueue.run<ITabSessionMeta | null>('Session.newTab');
    if (!meta) throw new Error('A browserless session cannot open tabs.');
    return this.addTab(meta);
  }

  public async getTabs(): Promise<CoreTab[]> {
    const tabSessionMetas = await this.commandQueue.run<ITabSessionMeta[]>('Session.getTabs');
    const current = new Set(tabSessionMetas.map(x => x.tabId));
    for (const id of this.tabsById.keys()) {
      if (!current.has(id)) this.tabsById.delete(id);
    }
    for (const tabMeta of tabSessionMetas) {
      this.addTab(tabMeta);
    }
    return [...this.tabsById.values()];
  }

  public addTab(tabMeta: ITabSessionMeta): CoreTab {
    let coreTab = this.tabsById.get(tabMeta.tabId);
    if (!coreTab) {
      coreTab = new CoreTab(
        { ...tabMeta, sessionName: this.sessionName },
        this.connectionToCore,
        this,
      );
      this.tabsById.set(tabMeta.tabId, coreTab);
    }
    return coreTab;
  }

  public removeTab(tab: CoreTab): void {
    this.tabsById.delete(tab.tabId);
  }

  // START OF PRIVATE APIS FOR DATASTORE /////////////////////////////////////////////////////////////

  public recordOutput(changes: IOutputChangeToRecord[]): void {
    for (const change of changes as any[]) {
      change.lastCommandId = this.lastCommandId;
    }
    this.commandQueue.record({ command: 'Session.recordOutput', args: changes });
  }

  public async setSnippet(key: string, value: any): Promise<void> {
    await this.commandQueue.run('Session.setSnippet', key, value, Date.now());
  }

  public async getCollectedAssetNames(
    sessionId: string,
  ): Promise<{ resources: string[]; elements: string[]; snippets: string[] }> {
    return await this.commandQueue.run('Session.getCollectedAssetNames', sessionId);
  }

  public async getSnippets(sessionId: string, name: string): Promise<IDataSnippet[]> {
    return await this.commandQueue.run('Session.getSnippets', sessionId, name);
  }

  public async getDetachedElements(sessionId: string, name: string): Promise<IDetachedElement[]> {
    return await this.commandQueue.run('Session.getDetachedElements', sessionId, name);
  }

  public async getDetachedResources(sessionId: string, name: string): Promise<IDetachedResource[]> {
    return await this.commandQueue.run('Session.getDetachedResources', sessionId, name);
  }

  // END OF PRIVATE APIS FOR DATASTORE ///////////////////////////////////////////////////////////////

  // A lost transport cannot deliver the remote close event. A deadline cannot
  // wait behind the very command (or output flush) that exceeded the budget.
  public terminate(error: Error, closeRemote: boolean): void {
    if (this.isClosed) return;
    this.commandQueue.stop(error);
    for (const tab of this.tabsById.values()) tab.commandQueue.stop(error);
    if (closeRemote) {
      void this.commandQueue.runOutOfBand('Session.close', true).catch(() => null);
    }
    this.finishClose();
  }

  public async close(force = false): Promise<void> {
    await this.closingPromise;
    if (this.isClosing || this.isClosed) return;

    try {
      this.isClosing = true;
      this.closeCliPrompt();
      this.closingPromise = this.doClose(force);
      const result = await this.closingPromise;
      this.closingPromise = null;
      if (result?.didKeepAlive === true && !this.isClosed) {
        this.isClosing = false;
        const didClose = new Resolvable<void>();
        this.once('close', didClose.resolve);
        await this.addEventListener(null, 'close', didClose.resolve);
        if (this.isClosed) return;
        await this.watchRelaunchLogs();
        if (this.isClosed) return;
        this.keepAlivePrompt = new CoreKeepAlivePrompt(
          result.message ?? '',
          this.close.bind(this, true),
        );
        await didClose;
      }
    } finally {
      this.finishClose();
    }
  }

  private finishClose(): void {
    if (this.isClosed) return;
    this.isClosed = true;
    this.closeCliPrompt();
    loggerSessionIdNames.delete(this.sessionId);
    this.emit('close');
  }

  public async addEventListener(
    jsPath: IJsPath | null | undefined,
    eventType: string,
    listenerFn: (...args: any[]) => void,
    options?: unknown,
  ): Promise<void> {
    if (eventType === 'command') {
      this.emitter.on(eventType, listenerFn);
    } else {
      await this.eventHeap.addListener(jsPath, eventType, listenerFn, options);
    }
  }

  public async removeEventListener(
    jsPath: IJsPath | null | undefined,
    eventType: string,
    listenerFn: (...args: any[]) => void,
  ): Promise<void> {
    if (eventType === 'command') {
      this.emitter.off(eventType, listenerFn);
    } else {
      await this.eventHeap.removeListener(jsPath, eventType, listenerFn);
    }
  }

  public async pause(): Promise<void> {
    await this.commandQueue.run('Session.pauseCommands');
  }

  private async doClose(force: boolean): Promise<{ didKeepAlive: boolean; message: string }> {
    await this.commandQueue.flush();
    for (const tab of this.tabsById.values()) {
      await tab.flush();
    }
    return await this.commandQueue.runOutOfBand('Session.close', force);
  }

  private closeCliPrompt(): void {
    if (this.keepAlivePrompt) {
      this.keepAlivePrompt.close();
      this.keepAlivePrompt = null;
    }
  }

  private async watchRelaunchLogs(): Promise<void> {
    await this.addEventListener(null, 'rerun-stdout', msg => process.stdout.write(msg));
    await this.addEventListener(null, 'rerun-stderr', msg => process.stderr.write(msg));
    await this.addEventListener(null, 'rerun-kept-alive', () => {
      if (!this.keepAlivePrompt?.message) return;
      // biome-ignore lint/suspicious/noConsole: prints to the console on purpose
      console.log(this.keepAlivePrompt.message);
    });
  }
}

addGlobalInstance(CoreSession);

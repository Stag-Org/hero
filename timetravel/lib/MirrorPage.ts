import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import IViewport from '@stag-org/unblocked-specification/agent/browser/IViewport';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import InjectedScripts, { CorePageInjectedScript } from '@stag-org/hero-core/lib/InjectedScripts';
import { IMouseEventRecord } from '@stag-org/hero-core/models/MouseEventsTable';
import { IScrollRecord } from '@stag-org/hero-core/models/ScrollEventsTable';
import DomChangesTable, {
  IDocument,
  IDomChangeRecord,
  IDomRecording,
  IPaintEvent,
} from '@stag-org/hero-core/models/DomChangesTable';
import Log from '@stag-org/commons/lib/Logger';
import * as fs from 'fs';
import { Tab } from '@stag-org/hero-core';
import { IFrame } from '@stag-org/unblocked-specification/agent/browser/IFrame';
import Queue from '@stag-org/commons/lib/Queue';
import { ITabEventParams } from '@stag-org/hero-core/lib/Tab';
import Page from '@stag-org/unblocked-agent/lib/Page';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import BrowserContext from '@stag-org/unblocked-agent/lib/BrowserContext';
import MirrorNetwork from './MirrorNetwork';

const { log } = Log(module);

const installedScriptsSymbol = Symbol.for('MirrorPageScripts');

export default class MirrorPage extends TypedEventEmitter<{
  close: void;
  open: void;
  // no loaderId for an in-page navigation
  goto: { url: string; loaderId?: string };
  paint: { paintIndex: number };
}> {
  public static newPageOptions = {
    runPageScripts: false,
    enableDomStorageTracker: false,
    installJsPathIntoDefaultContext: true,
  };

  // set by attachToPage (or openInContext) before use; released on close
  public page!: Page;
  public isReady: Promise<void> | null = null;
  public get pageId(): string {
    return this.page?.id;
  }

  public get loadedPaintEvent(): IPaintEvent {
    return this.domRecording.paintEvents[this.loadedPaintIndex];
  }

  public get hasSubscription(): boolean {
    return !!this.subscribeToTab;
  }

  // set in the constructor (setDomRecording); released when a subscribed tab closes with cleanup
  public domRecording!: IDomRecording;

  private events = new EventSubscriber();
  private pageEvents = new EventSubscriber();
  private createdPage = false;
  private sessionId?: string;
  private pendingDomChanges: IDomChangeRecord[] = [];
  private loadedDocument: IDocument | null = null;
  private paintEventByTimestamp: { [timestamp: number]: IPaintEvent } = {};
  private isLoadedDocumentDirty = false;
  private subscribeToTab: Tab | null = null;
  private loadQueue = new Queue(undefined, 1);
  private logger: IBoundLog;
  private loadedPaintIndex = -1;

  private get useIsolatedContext(): boolean {
    return this.page.installJsPathIntoIsolatedContext;
  }

  constructor(
    public network: MirrorNetwork,
    domRecording: IDomRecording,
    public showChromeInteractions = false,
    private debugLogging = true,
    private readonly ownsNetwork = false,
  ) {
    super();
    this.setDomRecording(domRecording);
    this.onPageEvents = this.onPageEvents.bind(this);
    this.logger = log.createChild(module);
  }

  public async attachToPage(page: Page, sessionId: string, setReady = true): Promise<void> {
    this.page = page;
    this.logger = log.createChild(module, { sessionId });
    let readyResolvable: Resolvable<void> | undefined;
    if (setReady) {
      readyResolvable = new Resolvable<void>();
      this.isReady = readyResolvable.promise;
    }
    try {
      this.pageEvents.close();
      this.pageEvents.once(page, 'close', this.close.bind(this));
      if (this.debugLogging) {
        this.pageEvents.on(page, 'console', msg => {
          this.logger.info('MirrorPage.console', msg);
        });
        this.pageEvents.on(page, 'crashed', msg => {
          this.logger.info('MirrorPage.crashed', msg);
        });
      }

      const promises: (Promise<any> | null)[] = [
        page.setNetworkRequestInterceptor(this.network.mirrorNetworkRequests, true),
      ];

      const marker = page as unknown as { [installedScriptsSymbol]?: boolean };
      if (marker[installedScriptsSymbol]) {
        promises.push(
          page.mainFrame.evaluate(`window.domReplayer.reset()`, {
            isolateFromWebPageEnvironment: this.useIsolatedContext,
          }),
        );
      } else {
        promises.push(
          this.showChromeInteractions
            ? InjectedScripts.installInteractionScript(page, this.useIsolatedContext)
            : null,
          page.addNewDocumentScript(injectedScript, this.useIsolatedContext),
          // .then(() => page.reload()),
        );
      }
      await Promise.all(promises);
      marker[installedScriptsSymbol] = true;
      readyResolvable?.resolve();
    } catch (error) {
      this.pageEvents.close();
      if (readyResolvable) {
        readyResolvable.reject(error as Error, true);
        this.isReady = null;
        this.page = null as unknown as Page;
      }
      throw error;
    }
  }

  public async openInContext(
    context: BrowserContext,
    sessionId: string,
    viewport?: IViewport,
    onPage?: (page: Page) => Promise<void>,
  ): Promise<void> {
    if (this.isReady) return await this.isReady;

    this.sessionId = sessionId;
    this.logger = log.createChild(module, { sessionId });
    const ready = new Resolvable<void>();
    this.isReady = ready.promise;
    try {
      this.page = await context.newPage(MirrorPage.newPageOptions);
      this.createdPage = true;
      await this.attachToPage(this.page, sessionId, false);

      if (onPage) await onPage(this.page);
      if (viewport) {
        await this.page.devtoolsSession.send('Emulation.setDeviceMetricsOverride', {
          height: viewport.height,
          width: viewport.width,
          // 0 leaves the device scale factor as it is
          deviceScaleFactor: viewport.deviceScaleFactor ?? 0,
          mobile: false,
        });
      }
    } catch (error) {
      this.pageEvents.close();
      if (this.createdPage && this.page && !this.page.isClosed) {
        await this.page.close().catch(() => null);
      }
      this.createdPage = false;
      this.page = null as unknown as Page;
      ready.reject(error as Error, true);
      this.isReady = null;
      throw error;
    }
    ready.resolve();
    this.emit('open');
  }

  public async replaceDomRecording(domRecording: IDomRecording): Promise<void> {
    await this.loadQueue.run(async () => {
      this.setDomRecording(domRecording);
      if (this.loadedDocument) {
        this.isLoadedDocumentDirty = true;
        await this.injectPaintEvents(this.loadedDocument);
      }
    });
  }

  public getPaintIndex(timestamp: number): number {
    this.processPendingDomChanges();
    const paint = this.paintEventByTimestamp[timestamp];
    if (!paint) return -1;
    return this.domRecording.paintEvents.indexOf(paint);
  }

  public subscribe(tab: Tab, cleanupOnTabClose = true): void {
    if (this.subscribeToTab) throw new Error('This MirrorPage is already subscribed to a tab');

    // NOTE: domNodePathByFrameId and mainFrameIds are live objects
    this.domRecording.domNodePathByFrameId = tab.session.db.frames.frameDomNodePathsById;
    this.domRecording.mainFrameIds = tab.session.db.frames.mainFrameIds(tab.tabId);
    const onPageEvents = this.events.on(tab, 'page-events', this.onPageEvents);
    this.events.once(tab, 'close', () => {
      this.events.off(onPageEvents);
      this.subscribeToTab = null;
      if (cleanupOnTabClose) {
        // release the recording; this MirrorPage isn't used after its tab closes
        this.domRecording = null as unknown as IDomRecording;
        this.loadedPaintIndex = -1;
        this.pendingDomChanges.length = 0;
        this.loadedDocument = null;
        this.isReady = null;
        // @ts-ignore
        this.loadQueue.reset();
      } else {
        this.domRecording.domNodePathByFrameId = { ...tab.session.db.frames.frameDomNodePathsById };
        this.domRecording.mainFrameIds = new Set(tab.session.db.frames.mainFrameIds(tab.tabId));
      }
    });
    this.subscribeToTab = tab;
  }

  public async load(newPaintIndex?: number, overlayLabel?: string): Promise<void>;
  public async load<T>(
    newPaintIndex: number | undefined,
    overlayLabel: string | undefined,
    afterLoadedCb: () => Promise<T>,
  ): Promise<T>;
  public async load<T>(
    newPaintIndex?: number,
    overlayLabel?: string,
    afterLoadedCb?: () => Promise<T>,
  ): Promise<T | undefined> {
    await this.isReady;
    // only allow 1 load at a time
    return await this.loadQueue.run<T | undefined>(async () => {
      if (this.subscribeToTab && !newPaintIndex) {
        await this.subscribeToTab.flushDomChanges();
      }
      this.processPendingDomChanges();
      newPaintIndex ??= this.domRecording.paintEvents.length - 1;
      this.loadedPaintIndex = newPaintIndex;

      const loadingDocument = this.getActiveDocument(newPaintIndex);

      let isLoadingDocument = false;
      if (
        loadingDocument &&
        (loadingDocument.url !== this.page.mainFrame.url ||
          newPaintIndex === -1 ||
          loadingDocument.paintStartTimestamp !== this.loadedDocument?.paintStartTimestamp)
      ) {
        isLoadingDocument = true;

        if (this.debugLogging) {
          this.logger.info('MirrorPage.navigate', {
            newPaintIndex,
            url: loadingDocument.url,
          });
        }
        // A fragment-only navigation reuses the old document and its node IDs.
        const target = loadingDocument.url;
        const current = this.page.mainFrame.url;
        if (target.includes('#') && current?.split('#')[0] === target.split('#')[0]) {
          const blank = await this.page.navigate('about:blank');
          await this.page.mainFrame.waitForLifecycleEvent('DOMContentLoaded', blank.loaderId);
        }
        const loader = await this.page.navigate(target);

        this.emit('goto', { url: loadingDocument.url, loaderId: loader.loaderId });
        await this.page.mainFrame.waitForLifecycleEvent('DOMContentLoaded', loader.loaderId);
        this.loadedDocument = loadingDocument;
        this.isLoadedDocumentDirty = true;
      }

      if (this.isLoadedDocumentDirty && this.loadedDocument) {
        await this.injectPaintEvents(this.loadedDocument);
      }

      if (newPaintIndex >= 0) {
        if (this.debugLogging) {
          this.logger.info('MirrorPage.loadPaintEvents', {
            newPaintIndex,
          });
        }

        this.emit('paint', { paintIndex: newPaintIndex });
        const showOverlay = (overlayLabel || isLoadingDocument) && this.showChromeInteractions;

        if (showOverlay) await this.evaluate('window.overlay();');

        await this.evaluate(`window.setPaintIndex(${newPaintIndex});`);

        if (showOverlay) {
          const options = {
            notify: overlayLabel,
            hide: !overlayLabel,
          };
          await this.evaluate(`window.overlay(${JSON.stringify(options)});`);
        }
      }
      if (afterLoadedCb) return await afterLoadedCb();
      return undefined;
    });
  }

  public async showInteractions(
    highlightNodeIds: { frameId: number; nodeIds: number[] } | undefined,
    mouse: IMouseEventRecord | undefined,
    scroll: IScrollRecord | undefined,
  ): Promise<void> {
    if (!this.showChromeInteractions) return;
    const args = [highlightNodeIds, mouse, scroll].map(x => {
      if (!x) return 'undefined';
      return JSON.stringify(this.applyFrameNodePath(x));
    });
    await this.evaluate(`window.replayInteractions(${args.join(',')});`);
  }

  public async showStatusText(text: string): Promise<void> {
    if (!this.showChromeInteractions) return;
    await this.evaluate(`window.showReplayStatus("${text}");`);
  }

  public async close(): Promise<void> {
    this.pageEvents.close();
    this.loadQueue.reset();
    this.loadedPaintIndex = -1;
    this.isReady = null;
    if (this.page && !this.page.isClosed) {
      if (this.createdPage) {
        await this.page.close();
      } else {
        await this.page.reset();
      }
    }

    this.createdPage = false;
    this.subscribeToTab = null;
    // release the page; nothing reads it after close
    this.page = null as unknown as Page;
    this.loadedDocument = null;
    if (this.ownsNetwork) this.network.close();
    this.events.close();
    this.emit('close');
  }

  public async getNodeOuterHtml(
    paintIndex: number,
    nodeId: number,
    frameElementNodePointerId?: number,
    recordedFrameId?: number,
  ): Promise<{ html: string | null; url: string | undefined }> {
    return await this.load(paintIndex, undefined, async () => {
      const path =
        recordedFrameId === undefined
          ? undefined
          : this.domRecording.domNodePathByFrameId?.[recordedFrameId];
      const frame =
        path === undefined
          ? await this.getFrameWithDomNodeId(frameElementNodePointerId)
          : await this.getFrameByPath(path);
      if (!frame)
        throw new Error(`No frame was found for the frame element (${frameElementNodePointerId}).`);
      const url = frame.url;
      const html = await frame.evaluate<string | null>(
        `(() => {
     const node = NodeTracker.getWatchedNodeWithId(${nodeId});
     if (node) return node.outerHTML;
     return null;
   })()`,
        { retriesWaitingForLoad: 2, isolateFromWebPageEnvironment: this.useIsolatedContext },
      );
      return { url, html };
    });
  }

  public async outerHTML(): Promise<string> {
    return await this.page.mainFrame.outerHTML();
  }

  public getDomRecordingSince(sinceTimestamp: number): IDomRecording {
    this.processPendingDomChanges();
    return {
      mainFrameIds: new Set(this.domRecording.mainFrameIds),
      paintEvents: this.domRecording.paintEvents.map(x => {
        if (x.timestamp <= sinceTimestamp) return { ...x, changeEvents: [] };
        return x;
      }),
      documents: [...this.domRecording.documents],
      domNodePathByFrameId: { ...this.domRecording.domNodePathByFrameId },
    };
  }

  private async getFrameByPath(path: string): Promise<IFrame | undefined> {
    // Frame element node numbers are local to the containing document.
    const [root, ...segments] = path.split('_');
    if (root !== 'main') return undefined;
    let parent: IFrame = this.page.mainFrame;
    for (const segment of segments) {
      const nodeId = Number(segment);
      if (!Number.isSafeInteger(nodeId) || nodeId <= 0) return undefined;
      const child = await this.getFrameWithDomNodeId(nodeId, parent.id);
      if (!child) return undefined;
      parent = child;
    }
    return parent;
  }

  private async getFrameWithDomNodeId(
    frameDomNodeId: number | undefined,
    parentId?: string,
  ): Promise<IFrame | undefined> {
    if (!frameDomNodeId) return this.page.mainFrame;
    for (const frame of this.page.frames) {
      if (!frame.parentId || (parentId !== undefined && frame.parentId !== parentId)) continue;

      try {
        const frameNodePointerId = await frame.getFrameElementNodePointerId();
        if (frameNodePointerId === frameDomNodeId) {
          return frame;
        }
      } catch (error) {
        this.logger.warn('Error matching frame nodeId to environment', {
          error,
        });
        // just keep looking?
      }
    }
    return undefined;
  }

  private getActiveDocument(newPaintIndex: number): IDocument | undefined {
    let activeDocumentTimestamp = Date.now();
    if (newPaintIndex < 0) {
      if (this.domRecording.documents.length) {
        activeDocumentTimestamp = this.domRecording.documents[0]?.paintStartTimestamp;
      }
    } else {
      activeDocumentTimestamp = this.domRecording.paintEvents[newPaintIndex].timestamp;
    }
    let loadingDocument: IDocument | undefined;
    for (const document of this.domRecording.documents) {
      if (!document.isMainframe) continue;
      if (document.paintStartTimestamp <= activeDocumentTimestamp) {
        loadingDocument = document;
      }
    }
    return loadingDocument;
  }

  private setDomRecording(domRecording: IDomRecording): void {
    this.domRecording = domRecording;
    this.paintEventByTimestamp = {};
    for (const paint of this.domRecording.paintEvents) {
      this.paintEventByTimestamp[paint.timestamp] = paint;
    }
    for (const document of this.domRecording.documents) {
      this.network.registerDoctype(document.url, document.doctype);
    }
  }

  private processPendingDomChanges(): void {
    if (!this.pendingDomChanges.length) return;

    const domChangeRecords = [...this.pendingDomChanges];
    this.pendingDomChanges.length = 0;
    const domRecording = DomChangesTable.toDomRecording(
      domChangeRecords,
      this.domRecording.mainFrameIds,
      this.domRecording.domNodePathByFrameId,
    );

    const loadedDocument = this.loadedDocument;
    const nextDocument = loadedDocument
      ? this.domRecording.documents.find(
          x => x.isMainframe && x.paintStartTimestamp > loadedDocument.paintStartTimestamp,
        )
      : null;

    let needsPaintSort = false;
    const lastPaint = this.domRecording.paintEvents[this.domRecording.paintEvents.length - 1];
    for (const paint of domRecording.paintEvents) {
      const existing = this.paintEventByTimestamp[paint.timestamp];

      if (loadedDocument && paint.timestamp >= loadedDocument.paintStartTimestamp) {
        if (!nextDocument || paint.timestamp < nextDocument.paintStartTimestamp) {
          this.isLoadedDocumentDirty = true;
        }
      }

      if (!existing) {
        needsPaintSort ||= paint.timestamp < lastPaint?.timestamp;

        this.domRecording.paintEvents.push(paint);
        this.paintEventByTimestamp[paint.timestamp] = paint;
      } else {
        for (const change of paint.changeEvents) {
          existing.changeEvents.push(change);
        }
        existing.changeEvents.sort((a, b) => {
          if (a.frameId === b.frameId) return a.eventIndex - b.eventIndex;
          return a.frameId - b.frameId;
        });
      }
    }
    if (needsPaintSort) {
      this.domRecording.paintEvents.sort((a, b) => a.timestamp - b.timestamp);
    }

    for (const document of domRecording.documents) {
      document.paintEventIndex = this.domRecording.paintEvents.indexOf(
        this.paintEventByTimestamp[document.paintStartTimestamp],
      );
      this.domRecording.documents.push(document);
      this.network.registerDoctype(document.url, document.doctype);
    }
  }

  private onPageEvents(event: ITabEventParams['page-events']): void {
    const { domChanges } = event.records;
    for (const record of domChanges) {
      this.pendingDomChanges.push(record);
    }
  }

  private async evaluate<T>(expression: string): Promise<T> {
    await this.isReady;
    return await this.page.mainFrame.evaluate(expression, {
      isolateFromWebPageEnvironment: this.useIsolatedContext,
      retriesWaitingForLoad: 2,
    });
  }

  private applyFrameNodePath<T extends { frameId: number }>(
    item: T | undefined,
  ): (T & { frameIdPath: string | undefined }) | undefined {
    if (!item) return undefined;
    const result = item as T & { frameIdPath: string | undefined };
    result.frameIdPath = this.domRecording.domNodePathByFrameId?.[item.frameId];
    return result;
  }

  private isLoadedDocument(document: IDocument): boolean {
    if (!this.loadedDocument) return false;
    if (this.loadedDocument === document) return true;
    return (
      this.loadedDocument.paintStartTimestamp === document.paintStartTimestamp &&
      this.loadedDocument.url === document.url
    );
  }

  private async injectPaintEvents(document: IDocument): Promise<void> {
    if (!document.isMainframe) throw new Error('Must inject PaintEvents from Mainframe');
    if (this.isLoadedDocument(document) && !this.isLoadedDocumentDirty) {
      return;
    }

    this.loadedDocument = document;
    this.isLoadedDocumentDirty = false;

    const columns = [
      'action',
      'nodeId',
      'nodeType',
      'textContent',
      'tagName',
      'namespaceUri',
      'parentNodeId',
      'previousSiblingId',
      'attributeNamespaces',
      'attributes',
      'properties',
      'frameId',
    ] as const;

    const nextDocument = this.domRecording.documents.find(
      x => x.isMainframe && x.paintStartTimestamp > document.paintStartTimestamp,
    );

    const tagNames: { [tagName: string]: number } = {};
    const tagNamesById: { [tagId: number]: string } = {};
    let tagCounter = 0;

    // one list of rows (column values, in the order of columns) per paint event
    const events: unknown[][] = [];
    const { paintEvents, domNodePathByFrameId } = this.domRecording;
    for (let idx = 0; idx < paintEvents.length; idx += 1) {
      const changes: unknown[] = [];
      events.push(changes);

      const paintEvent = paintEvents[idx];
      if (!paintEvent || !paintEvent.changeEvents.length) continue;
      if (paintEvent.timestamp < document.paintStartTimestamp) continue;
      if (nextDocument && paintEvent.timestamp >= nextDocument.paintStartTimestamp) continue;

      for (const change of paintEvent.changeEvents) {
        if (change.tagName && tagNames[change.tagName] === undefined) {
          tagCounter += 1;
          tagNamesById[tagCounter] = change.tagName;
          tagNames[change.tagName] = tagCounter;
        }
        const record = columns.map(col => {
          const prop = change[col];
          if (col === 'tagName') return tagNames[prop as string];
          return prop;
        });
        changes.push(record);
      }
    }

    await this.evaluate(
      `(function replayEvents(){
    const exports = {};
    window.isMainFrame = true;
    window.selfFrameIdPath = 'main';
    window.showMouseInteractions = true;

    const records = ${paintRowsToJs(events)};
    const tagNamesById = ${JSON.stringify(tagNamesById)};
    const domNodePathsByFrameId = ${JSON.stringify(domNodePathByFrameId ?? {})};
    
    const paintEvents = [];
    for (const event of records) {
      const changeEvents = [];
      paintEvents.push(changeEvents);
      for (const [${columns.join(',')}] of event) {
        const event = { ${columns.join(',')} };
        event.frameIdPath = domNodePathsByFrameId[frameId];
        if (frameId && !event.frameIdPath) continue;
        if (event.tagName !== undefined) event.tagName = tagNamesById[event.tagName];
        changeEvents.push(event);
      }
    }

    window.loadPaintEvents(paintEvents);
})();
//# sourceURL=hero/timetravel/MirrorPage.ts`,
    );
  }
}

const pageScripts = {
  DomActions: fs.readFileSync(`${__dirname}/../injected-scripts/DomActions.js`, 'utf8'),
  domReplayer: fs.readFileSync(`${__dirname}/../injected-scripts/domReplayer.js`, 'utf8'),
  domReplayerUI: fs.readFileSync(`${__dirname}/../injected-scripts/domReplayerUI.js`, 'utf8'),
};

const injectedScript = `(function mirrorInjectedScripts() {
  ${CorePageInjectedScript};

  ${pageScripts.DomActions};
  window.waitForFramesReady = true;
  ${pageScripts.domReplayer};
  ${pageScripts.domReplayerUI};
  
  window.blockClickAndSubmit = true;
})();`;

/**
 * The paint rows as a JavaScript literal, with an empty slot for each null or undefined column to keep it short.
 * Only whole values are left out: replacing ",null" in the JSON text also cut it out of strings, such as text
 * content, so detached elements and their HTML came back changed (#186).
 */
export function paintRowsToJs(events: unknown[][]): string {
  const column = (value: unknown): string =>
    value === null || value === undefined ? '' : JSON.stringify(value);
  const row = (record: unknown): string =>
    Array.isArray(record) ? `[${record.map(column).join(',')}]` : JSON.stringify(record);
  return `[${events.map(changes => `[${changes.map(row).join(',')}]`).join(',')}]`;
}

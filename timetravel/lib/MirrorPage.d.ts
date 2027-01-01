import IViewport from '@stag-org/unblocked-specification/agent/browser/IViewport';
import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import { IMouseEventRecord } from '@stag-org/hero-core/models/MouseEventsTable';
import { IScrollRecord } from '@stag-org/hero-core/models/ScrollEventsTable';
import { IDomRecording, IPaintEvent } from '@stag-org/hero-core/models/DomChangesTable';
import { Tab } from '@stag-org/hero-core';
import Page from '@stag-org/unblocked-agent/lib/Page';
import BrowserContext from '@stag-org/unblocked-agent/lib/BrowserContext';
import MirrorNetwork from './MirrorNetwork';
export default class MirrorPage extends TypedEventEmitter<{
    close: void;
    open: void;
    goto: {
        url: string;
        loaderId?: string;
    };
    paint: {
        paintIndex: number;
    };
}> {
    network: MirrorNetwork;
    showChromeInteractions: boolean;
    private debugLogging;
    private readonly ownsNetwork;
    static newPageOptions: {
        runPageScripts: boolean;
        enableDomStorageTracker: boolean;
        installJsPathIntoDefaultContext: boolean;
    };
    page: Page;
    isReady: Promise<void> | null;
    get pageId(): string;
    get loadedPaintEvent(): IPaintEvent;
    get hasSubscription(): boolean;
    domRecording: IDomRecording;
    private events;
    private pageEvents;
    private createdPage;
    private sessionId?;
    private pendingDomChanges;
    private loadedDocument;
    private paintEventByTimestamp;
    private isLoadedDocumentDirty;
    private subscribeToTab;
    private loadQueue;
    private logger;
    private loadedPaintIndex;
    private get useIsolatedContext();
    constructor(network: MirrorNetwork, domRecording: IDomRecording, showChromeInteractions?: boolean, debugLogging?: boolean, ownsNetwork?: boolean);
    attachToPage(page: Page, sessionId: string, setReady?: boolean): Promise<void>;
    openInContext(context: BrowserContext, sessionId: string, viewport?: IViewport, onPage?: (page: Page) => Promise<void>): Promise<void>;
    replaceDomRecording(domRecording: IDomRecording): Promise<void>;
    getPaintIndex(timestamp: number): number;
    subscribe(tab: Tab, cleanupOnTabClose?: boolean): void;
    load(newPaintIndex?: number, overlayLabel?: string): Promise<void>;
    load<T>(newPaintIndex: number | undefined, overlayLabel: string | undefined, afterLoadedCb: () => Promise<T>): Promise<T>;
    showInteractions(highlightNodeIds: {
        frameId: number;
        nodeIds: number[];
    } | undefined, mouse: IMouseEventRecord | undefined, scroll: IScrollRecord | undefined): Promise<void>;
    showStatusText(text: string): Promise<void>;
    close(): Promise<void>;
    getNodeOuterHtml(paintIndex: number, nodeId: number, frameElementNodePointerId?: number, recordedFrameId?: number): Promise<{
        html: string | null;
        url: string | undefined;
    }>;
    outerHTML(): Promise<string>;
    getDomRecordingSince(sinceTimestamp: number): IDomRecording;
    private getFrameByPath;
    private getFrameWithDomNodeId;
    private getActiveDocument;
    private setDomRecording;
    private processPendingDomChanges;
    private onPageEvents;
    private evaluate;
    private applyFrameNodePath;
    private isLoadedDocument;
    private injectPaintEvents;
}
/**
 * The paint rows as a JavaScript literal, with an empty slot for each null or undefined column to keep it short.
 * Only whole values are left out: replacing ",null" in the JSON text also cut it out of strings, such as text
 * content, so detached elements and their HTML came back changed (#186).
 */
export declare function paintRowsToJs(events: unknown[][]): string;

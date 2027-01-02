import { IFrontendDomChangeEvent } from '@stag-org/hero-interfaces/IDomChangeEvent';
declare global {
    interface Window {
        loadPaintEvents(paintEvents: IFrontendDomChangeEvent[][]): void;
        applyDomChanges(changes: IFrontendDomChangeEvent[]): void;
        domReplayer: DomReplayer;
        setPaintIndex(index: number): void;
        repositionInteractElements(): void;
        debugLogs: any[];
        isMainFrame: boolean;
        debugToConsole: boolean;
        waitForFramesReady?: boolean;
        selfFrameIdPath: string;
    }
    function debugLog(message: string, ...args: any[]): void;
}
declare class DomReplayer {
    private paintEvents;
    private loadedIndex;
    private paintSignatures;
    private pendingDelegatedEventsByChildNodeId;
    private childHistory;
    private pendingDomChanges;
    private frameContentWindows;
    constructor();
    reset(): void;
    loadPaintEvents(newPaintEvents: IFrontendDomChangeEvent[][]): void;
    setPaintIndex(index: number): void;
    private applyDomChanges;
    private delegateToChildFrame;
    private sendPendingEvents;
    private setChildFrameIsReady;
    static register(): void;
    static load(): void;
}
export {};

import type { IScrollRecord } from '@stag-org/hero-core/models/ScrollEventsTable';
import type { IMouseEventRecord } from '@stag-org/hero-core/models/MouseEventsTable';
declare global {
    interface Window {
        selfFrameIdPath: string;
        blockClickAndSubmit: boolean;
        debugLogs: any[];
        debugToConsole: boolean;
        showMouseInteractions: boolean;
        repositionInteractElements(): void;
        replayInteractions(resultNodeIds?: IHighlightedNodes, mouseEvent?: IFrontendMouseEvent, scrollEvent?: IFrontendScrollEvent): void;
        setInteractionDisplay(trackMouse: boolean, hideMouse: boolean, hideOverlays: boolean): void;
        getNodeById(id: number): Node | null | undefined;
    }
}
export interface IHighlightedNodes {
    frameIdPath: string;
    nodeIds: number[];
}
export interface IFrontendMouseEvent extends Omit<IMouseEventRecord, 'frameId' | 'tabId' | 'commandId' | 'timestamp' | 'event'> {
    frameIdPath: string;
}
export interface IFrontendScrollEvent extends Omit<IScrollRecord, 'frameId' | 'tabId' | 'commandId' | 'timestamp'> {
    frameIdPath: string;
}

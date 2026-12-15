import { IInteractionGroups, IInteractionStep, IMousePosition } from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import IInteractionsHelper, { IRectLookup, IViewportSize } from '@stag-org/unblocked-specification/agent/interact/IInteractionsHelper';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { INodePointer, IJsPath, INodeVisibility } from '@stag-org/js-path';
import IPoint from '@stag-org/unblocked-specification/agent/browser/IPoint';
import IMouseResult from '@stag-org/unblocked-specification/agent/interact/IMouseResult';
import IResolvablePromise from '@stag-org/commons/interfaces/IResolvablePromise';
import IRect from '@stag-org/unblocked-specification/agent/browser/IRect';
import Frame from './Frame';
import * as rectUtils from './rectUtils';
export default class Interactor implements IInteractionsHelper {
    get mousePosition(): IPoint;
    get scrollOffset(): Promise<IRect>;
    get doesBrowserAnimateScrolling(): boolean;
    beforeEachInteractionStep: (interactionStep: IInteractionStep, isMouseCommand: boolean) => Promise<void>;
    afterEachInteractionStep: (interactionStep: IInteractionStep, startTime: number) => Promise<void>;
    afterInteractionGroups: () => Promise<void>;
    logger: IBoundLog;
    viewportSize: IViewportSize;
    isPointWithinRect: typeof rectUtils.isPointWithinRect;
    createPointInRect: typeof rectUtils.createPointInRect;
    createScrollPointForRect: typeof rectUtils.createScrollPointForRect;
    isRectInViewport: typeof rectUtils.isRectInViewport;
    private preInteractionPaintStableStatus;
    private isReady;
    private paintedLoaderId;
    private readonly frame;
    private get hooks();
    private get browserContext();
    private get jsPath();
    private get mouse();
    private get keyboard();
    private playAllInteractions;
    constructor(frame: Frame);
    initialize(): Promise<void>;
    play(interactions: IInteractionGroups, resolvablePromise: IResolvablePromise<any>): void;
    reloadJsPath(jsPath: IJsPath): Promise<INodePointer>;
    lookupBoundingRect(mousePosition: IMousePosition, options?: {
        relativeToScrollOffset?: IPoint;
        includeNodeVisibility?: boolean;
        useLastKnownPosition?: boolean;
    }): Promise<IRectLookup>;
    createMousedownTrigger(nodeId: number): Promise<{
        nodeVisibility: INodeVisibility;
        didTrigger: () => Promise<IMouseResult>;
    }>;
    private playInteraction;
    /**
     * Headed Chrome ignores input until a page has shown its first frame (headless Chrome doesn't), so
     * a click sent right after a navigation can be lost. Waits for the document's first paint, at most
     * a second (a blank page never reports one).
     */
    private waitForFirstPaint;
    private getWindowOffset;
    private initializeViewport;
    private getInteractionRect;
    private getMousePositionXY;
    private injectScrollToPositions;
    static defaultPlayInteractions(interactionGroups: IInteractionGroups, runFn: (interactionStep: IInteractionStep) => Promise<void>): Promise<void>;
}

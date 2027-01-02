import type { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { IJsPath, INodePointer, INodeVisibility } from '@stag-org/js-path';
import IMouseResult from './IMouseResult';
import IPoint from '../browser/IPoint';
import { IMousePosition } from './IInteractions';
import IRect from '../browser/IRect';

export default interface IInteractionsHelper {
  mousePosition: IPoint;
  scrollOffset: Promise<IPoint>;
  viewportSize: IViewportSize;
  // Only for an iframe: the part of the page's viewport the frame covers. Positions in a frame are relative to the
  // page's viewport, not the frame's.
  frameBounds?: Promise<IRect>;
  logger: IBoundLog;
  doesBrowserAnimateScrolling: boolean;

  createMousedownTrigger(nodeId: number): Promise<{
    nodeVisibility: INodeVisibility;
    didTrigger: () => Promise<IMouseResult>;
  }>;

  // undefined when the path no longer finds a node
  reloadJsPath(jsPath: IJsPath): Promise<INodePointer | undefined>;
  lookupBoundingRect(
    mousePosition: IMousePosition,
    options?: {
      relativeToScrollOffset?: IPoint;
      includeNodeVisibility?: boolean;
      useLastKnownPosition?: boolean;
    },
  ): Promise<IRectLookup>;

  // rect utils
  createPointInRect(
    rect: IRect,
    options?: {
      paddingPercent?: { height: number; width: number };
      constrainToViewport?: IViewportSize;
    },
  ): IPoint;
  createScrollPointForRect(rect: IRect, viewport: IViewportSize): IPoint;
  // without an overlap, the width or height is 0
  intersectRects(a: IRect, b: IRect): IRect;
  isPointWithinRect(point: IPoint, rect: IRect): boolean;
  isRectInViewport(
    rect: IRect,
    viewport: { width: number; height: number },
    percent: number,
  ): { width: boolean; height: boolean };
}

export type IRectLookup = IRect & {
  elementTag?: string;
  nodeId?: number;
  nodeVisibility?: INodeVisibility;
};

export interface IViewportSize {
  width: number;
  height: number;
}

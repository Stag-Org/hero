import IMouseResult from '@stag-org/unblocked-specification/agent/interact/IMouseResult';
import { INodeVisibility } from '@stag-org/js-path';
import IWindowOffset from '@stag-org/unblocked-specification/agent/browser/IWindowOffset';

class MouseEvents {
  private static pendingEvent?: Promise<IMouseResult>;
  private static pendingEventResolve?: (result: IMouseResult) => void;
  private static targetNodeId?: number;
  private static containerOffset: { x: number; y: number } = { x: 0, y: 0 };

  public static init() {
    this.onMousedown = this.onMousedown.bind(this);
  }

  public static scrollIntoView(nodeId: number): boolean {
    const node = NodeTracker.getWatchedNodeWithId(nodeId, false);
    if (!node?.isConnected) return false;
    const element = node instanceof Element ? node : node.parentElement;
    if (!element) return false;
    const target = element.closest('select') ?? element;
    target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    return true;
  }

  public static getWindowOffset(): IWindowOffset {
    const scrollElement = document.scrollingElement ?? document.documentElement;
    return {
      innerHeight,
      innerWidth,
      scrollY: scrollElement?.scrollTop ?? 0,
      scrollX: scrollElement?.scrollLeft ?? 0,
      scrollHeight: scrollElement?.scrollHeight ?? 0,
      scrollWidth: scrollElement?.scrollWidth ?? 0,
    };
  }

  public static async waitForScrollStop(timeoutMillis: number) {
    const scrollElement = document.scrollingElement ?? document.documentElement;
    return new Promise<number[]>(resolve => {
      let left = 0;
      let top = 0;
      let consecutiveMatches = 0;
      let frame: number;
      // A background frame can stop receiving animation callbacks entirely.
      const timer = setTimeout(() => {
        cancelAnimationFrame(frame);
        resolve([scrollElement.scrollLeft, scrollElement.scrollTop]);
      }, timeoutMillis ?? 50);
      function sample(): void {
        const prevLeft = left;
        const prevTop = top;
        left = scrollElement.scrollLeft;
        top = scrollElement.scrollTop;
        consecutiveMatches = left === prevLeft && top === prevTop ? consecutiveMatches + 1 : 0;
        if (consecutiveMatches >= 2) {
          clearTimeout(timer);
          resolve([left, top]);
        } else {
          frame = requestAnimationFrame(sample);
        }
      }
      frame = requestAnimationFrame(sample);
    });
  }

  public static listenFor(
    nodeId: number,
    containerOffset: { x: number; y: number },
  ): INodeVisibility {
    if (this.targetNodeId) this.clearEvent(this.targetNodeId);

    const node = NodeTracker.getWatchedNodeWithId(nodeId);
    if (!node) throw new Error('Node not found');

    const visibility = this.getNodeVisibility(node);

    this.containerOffset = containerOffset;
    this.targetNodeId = nodeId;
    this.pendingEvent = new Promise<IMouseResult>(resolve => {
      this.pendingEventResolve = resolve;
    });

    // A visibility check can abandon this gesture without dispatching input.
    // Keep didTrigger available but do not intercept an unrelated future press.
    if (visibility.isClickable === false) return visibility;
    window.addEventListener('mousedown', this.onMousedown, {
      once: true,
      capture: true,
      passive: false,
    });

    return visibility;
  }

  public static didTrigger(nodeId: number) {
    try {
      if (this.targetNodeId !== nodeId) {
        throw new Error(`"mouseup" listener not found`);
      }

      // Input dispatch has completed. A missed press cannot arrive after listener removal.
      this.pendingEventResolve?.({ didClickLocation: false, pageX: 0, pageY: 0 });
      return this.pendingEvent;
    } finally {
      this.clearEvent(nodeId);
    }
  }

  private static onMousedown(event: MouseEvent) {
    // the listener is only added while a target is set
    if (this.targetNodeId === undefined) return false;
    const node = NodeTracker.getWatchedNodeWithId(this.targetNodeId)!;
    // Text has no hit box of its own. Use the same parent as the geometry lookup.
    const desiredClickTarget =
      node.nodeType === Node.TEXT_NODE ? (node.parentElement ?? node) : node;
    const targetNodeId = event.target ? NodeTracker.watchNode(event.target as Node) : undefined;
    const relatedTargetNodeId = event.relatedTarget
      ? NodeTracker.watchNode(event.relatedTarget as Node)
      : undefined;

    let hitElement = event.target as Node;
    let didClickLocation =
      desiredClickTarget.contains(hitElement) || desiredClickTarget === hitElement;
    if (!didClickLocation) {
      // try working around Chrome issues with shadow elements
      hitElement = ObjectAtPath.elementFromPoint(event.clientX, event.clientY);
      if (desiredClickTarget.contains(hitElement) || desiredClickTarget === hitElement) {
        didClickLocation = true;
      }
    }

    const result: IMouseResult = {
      pageX: this.containerOffset.x + event.pageX - window.scrollX,
      pageY: this.containerOffset.y + event.pageY - window.scrollY,
      targetNodeId,
      relatedTargetNodeId,
      didClickLocation,
    };

    if (!result.didClickLocation) {
      // The driver must still release the button. Keep the rejected gesture from
      // activating a replacement element, then disarm before the next press.
      const guard = new AbortController();
      const options = { capture: true, signal: guard.signal };
      const clear = (): void => guard.abort();
      const cancel = (next: MouseEvent): void => {
        if (!next.isTrusted || next.button !== event.button) return;
        next.preventDefault();
        next.stopImmediatePropagation();
        if (next.type === 'mouseup') setTimeout(clear, 0);
        else clear();
      };
      window.addEventListener('mouseup', cancel, options);
      window.addEventListener('click', cancel, options);
      window.addEventListener('auxclick', cancel, options);
      window.addEventListener('mousedown', clear, options);
      window.addEventListener('blur', clear, options);
      event.cancelBubble = true;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      // @ts-ignore
      result.targetNodePreview = generateNodePreview(hitElement);
      // @ts-ignore
      result.expectedNodePreview = generateNodePreview(desiredClickTarget);
      result.expectedNodeVisibility = this.getNodeVisibility(desiredClickTarget);
    }

    this.pendingEventResolve?.(result);
    return result.didClickLocation;
  }

  private static getNodeVisibility(node: Node): INodeVisibility {
    const objectAtPath = new ObjectAtPath();
    objectAtPath.objectAtPath = node;
    return objectAtPath.getComputedVisibility();
  }

  private static clearEvent(nodeId: number) {
    if (this.targetNodeId === nodeId) {
      window.removeEventListener('mousedown', this.onMousedown, true);
      this.pendingEvent = undefined;
      this.pendingEventResolve = undefined;
      this.targetNodeId = undefined;
    }
  }
}

MouseEvents.init();

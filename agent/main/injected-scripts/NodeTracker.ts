// have to add an import to use global define
import {} from '@stag-org/unblocked-specification/agent/browser/IWindowOffset';

interface IStaticNodeTracker {
  has(node: Node): boolean;
  getNodeId(node: Node | null | undefined): number | undefined;
  getWatchedNodeWithId(id: number, throwIfNotFound?: boolean): Node | undefined;
  watchNode(node: Node): number | undefined;
  track(node: Node): number | undefined;
  restore(id: number, node: Node): void;
}

declare global {
  interface Window {
    NodeTracker: IStaticNodeTracker;
  }
  let NodeTracker: IStaticNodeTracker;
}

type ITrackedNode = Node & { [key: symbol]: number | undefined };

function NodeTrackerStatics(staticClass: IStaticNodeTracker) {}

@NodeTrackerStatics
class NodeTracker {
  public static nodeIdSymbol = Symbol.for('heroNodeId');
  // Keep handles from a replaced document out of the new document's ID range.
  // Reserve 2^21 sequential IDs per range while staying inside Number.MAX_SAFE_INTEGER.
  private static nextId = crypto.getRandomValues(new Uint32Array(1))[0] * 2 ** 21 + 1;
  private static watchedNodesById = new Map<number, Node>();

  public static has(node: Node): boolean {
    return !!(node as ITrackedNode)[this.nodeIdSymbol];
  }

  public static getNodeId(node: Node | null | undefined): number | undefined {
    if (!node) return undefined;
    return (node as ITrackedNode)[this.nodeIdSymbol] ?? undefined;
  }

  public static watchNode(node: Node): number | undefined {
    let id = this.getNodeId(node);
    if (!id) {
      // extract so we detect any nodes that haven't been extracted yet. Ie, called from jsPath
      // set by Hero Core's page recorder, when it runs in this page
      const recorder = window as Window & {
        extractDomChanges?: () => unknown;
        trackElement?: (element: Element) => void;
      };
      recorder.extractDomChanges?.();
      if (!this.has(node)) recorder.trackElement?.(node as Element);
      id = this.track(node);
    }
    if (id === undefined) return undefined;

    this.watchedNodesById.set(id, node);
    return id;
  }

  public static track(node: Node): number | undefined {
    if (!node) return;
    if ((node as ITrackedNode)[this.nodeIdSymbol]) {
      return (node as ITrackedNode)[this.nodeIdSymbol];
    }
    const id = this.nextId;
    this.nextId += 1;
    (node as ITrackedNode)[this.nodeIdSymbol] = id;
    return id;
  }

  public static getWatchedNodeWithId(id: number, throwIfNotFound = true): Node | undefined {
    if (this.watchedNodesById.has(id)) {
      return this.watchedNodesById.get(id);
    }
    if (throwIfNotFound) throw new Error(`Node with id not found -> ${id}`);
  }

  public static restore(id: number, node: Node): void {
    (node as ITrackedNode)[this.nodeIdSymbol] = id;
    this.watchedNodesById.set(id, node);
    if (id >= this.nextId) this.nextId = id + 1;
  }
}

window.NodeTracker = NodeTracker;

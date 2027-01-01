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
export {};

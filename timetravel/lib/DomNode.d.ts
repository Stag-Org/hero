import { IDomChangeRecord } from '@stag-org/hero-core/models/DomChangesTable';
import { INodesById } from './DomRebuilder';
export default class DomNode {
    #private;
    private nodesById;
    readonly nodeId: number;
    parentNodeId?: number;
    previousSiblingId?: number;
    childNodeIds: number[];
    tagName?: string;
    namespaceUri?: string;
    classes?: Set<string>;
    id?: string | null;
    attributes: {
        [name: string]: string | null;
    };
    properties: {
        [name: string]: string;
    };
    nodeType?: NodeType;
    changes: IDomChangeRecord[];
    get isInShadowTree(): boolean;
    get isConnected(): boolean;
    get parentNode(): DomNode | undefined;
    get parentElement(): DomNode | null;
    get textContent(): string | undefined;
    get children(): DomNode[];
    constructor(nodesById: INodesById, nodeId: number);
    apply(change: IDomChangeRecord): void;
}
export declare enum NodeType {
    Element = 1,
    Text = 3,
    Comment = 8,
    Document = 9,
    DocumentType = 10,
    ShadowRoot = 40
}

import { DomActionType } from '@stag-org/hero-interfaces/IDomChangeEvent';
import { IDomChangeRecord } from '@stag-org/hero-core/models/DomChangesTable';
import { INodesById } from './DomRebuilder';

export default class DomNode {
  #textContent?: string;
  #isConnectedToHierarchy = false;

  // each is set by the first change that carries it
  parentNodeId?: number;
  previousSiblingId?: number;
  childNodeIds: number[] = [];
  tagName?: string;
  namespaceUri?: string;
  classes?: Set<string>;
  id?: string | null;
  // null: the attribute was removed
  attributes: { [name: string]: string | null } = {};
  properties: { [name: string]: string } = {};
  nodeType?: NodeType;
  changes: IDomChangeRecord[] = [];

  get isInShadowTree(): boolean {
    return this.nodeType === NodeType.ShadowRoot || this.parentNode?.isInShadowTree === true;
  }

  get isConnected(): boolean {
    if (this.#isConnectedToHierarchy === false) return false;
    if (!this.parentNode) {
      return this.nodeType === NodeType.Document || this.nodeType === NodeType.DocumentType;
    }
    return this.parentNode.isConnected;
  }

  get parentNode(): DomNode | undefined {
    if (this.parentNodeId === undefined) return undefined;
    return this.nodesById[this.parentNodeId];
  }

  get parentElement(): DomNode | null {
    let element = this.parentNode;
    while (element) {
      if (element.nodeType === NodeType.Element) return element;
      element = element.parentNode;
    }
    return null;
  }

  get textContent(): string | undefined {
    if (this.nodeType === NodeType.Element) {
      return this.children.map(x => x.textContent).join('\n');
    }
    return this.#textContent;
  }

  get children(): DomNode[] {
    return this.childNodeIds.map(x => this.nodesById[x]).filter(Boolean);
  }

  constructor(
    private nodesById: INodesById,
    readonly nodeId: number,
  ) {}

  apply(change: IDomChangeRecord): void {
    this.changes.push(change);

    if (change.namespaceUri) this.namespaceUri = change.namespaceUri;
    if (change.tagName) this.tagName = change.tagName;
    if (change.nodeType) this.nodeType = change.nodeType;
    if (change.textContent !== undefined) this.#textContent = change.textContent;

    if (change.attributes) {
      for (const [key, value] of Object.entries(change.attributes)) {
        if (key === 'id') this.id = value;
        if (key === 'class') this.classes = new Set((value ?? '').split(/\s+/).filter(Boolean));

        this.attributes[key] = value;
      }
    }
    if (change.properties) {
      for (const [key, value] of Object.entries(change.properties)) {
        this.properties[key] = value;
      }
    }

    if (change.action === DomActionType.added) {
      const previousParent = this.parentNode;
      const index = previousParent?.childNodeIds.indexOf(this.nodeId) ?? -1;
      if (previousParent && index >= 0) previousParent.childNodeIds.splice(index, 1);
      this.previousSiblingId = change.previousSiblingId;
    }

    if (change.parentNodeId) {
      this.parentNodeId = change.parentNodeId;
    }

    if (change.previousSiblingId) {
      this.previousSiblingId = change.previousSiblingId;
    }

    const parentNode = this.parentNode;
    if (change.action === DomActionType.removed) {
      const prevIndex = parentNode?.childNodeIds.indexOf(this.nodeId) ?? -1;
      if (parentNode && prevIndex !== -1) {
        parentNode.childNodeIds.splice(prevIndex, 1);
      }
      this.#isConnectedToHierarchy = false;
    }

    if (change.action === DomActionType.added) {
      this.#isConnectedToHierarchy = true;
      if (this.parentNodeId && parentNode) {
        const siblingIndex =
          change.previousSiblingId === undefined
            ? -1
            : parentNode.childNodeIds.indexOf(change.previousSiblingId);
        parentNode.childNodeIds.splice(siblingIndex + 1, 0, this.nodeId);
      }
    }
  }
}

export enum NodeType {
  Element = 1,
  Text = 3,
  Comment = 8,
  Document = 9,
  DocumentType = 10,
  ShadowRoot = 40,
}

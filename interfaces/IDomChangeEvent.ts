// tslint:disable-next-line
import type { UnixTimestamp } from './GenericTypes';

type Idx = number;

export type IDomChangeEvent = [DomActionType, INodeData, UnixTimestamp, Idx];

export enum DomActionType {
  newDocument = 0,
  location = 1,
  added = 2,
  removed = 3,
  text = 4,
  attribute = 5,
  property = 6,
}

export interface INodeData {
  id: number;
  nodeType?: number;
  textContent?: string;
  tagName?: string;
  namespaceUri?: string;
  previousSiblingId?: number;
  parentNodeId?: number;
  /** null: the attribute was removed */
  attributes?: { [key: string]: string | null };
  attributeNamespaces?: { [key: string]: string };
  properties?: { [key: string]: string | boolean | number | string[] };
}

export interface IFrontendDomChangeEvent extends Omit<INodeData, 'id'> {
  nodeId: number;
  eventIndex: number;
  action: DomActionType;
  previousLocation?: string;
  // null: the node had no previous sibling (or parent) before the change
  previousPreviousSiblingId?: number | null;
  previousParentNodeId?: number | null;
  previousTextContent?: string;
  // null: the attribute wasn't set before the change
  previousAttributes?: { [key: string]: string | null };
  previousProperties?: { [key: string]: string | boolean | number | string[] };
  frameIdPath?: string;
  frameId?: number;
}

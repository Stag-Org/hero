import { Database as SqliteDatabase } from 'better-sqlite3';
import SqliteTable from '@stag-org/commons/lib/SqliteTable';
import { DomActionType, IDomChangeEvent } from '@stag-org/hero-interfaces/IDomChangeEvent';
export default class DomChangesTable extends SqliteTable<IDomChangeRecord> {
    countByTimestamp: Map<number, number>;
    constructor(db: SqliteDatabase);
    insert(tabId: number, frameId: number, documentNavigationId: number | undefined, commandId: number, change: IDomChangeEvent): IDomChangeRecord;
    protected initialSubscriptionRecords(): IDomChangeRecord[];
    all(): IDomChangeRecord[];
    getFrameChanges(frameId: number, afterCommandId?: number): IDomChangeRecord[];
    getChangesSinceNavigation(navigationId: number): IDomChangeRecord[];
    static inflateRecord(record: IDomChangeRecord): IDomChangeRecord;
    static toDomRecording(domChangeRecords: IDomChangeRecord[], mainFrameIds: Set<number>, domNodePathByFrameId?: Record<number, string>, onlyLatestNavigation?: boolean): IDomRecording;
}
export interface IPaintEvent {
    timestamp: number;
    commandId: number;
    changeEvents: IDomChangeRecord[];
}
export interface IDomRecording {
    paintEvents: IPaintEvent[];
    domNodePathByFrameId?: Record<number, string>;
    mainFrameIds: Set<number>;
    documents: IDocument[];
}
export interface IDocument {
    isMainframe: boolean;
    paintStartTimestamp: number;
    paintEventIndex: number;
    frameId: number;
    url: string;
    doctype: string | null;
}
export interface IDomChangeRecord {
    commandId: number;
    tabId: number;
    frameId: number;
    documentNavigationId?: number;
    nodeId: number;
    timestamp: number;
    eventIndex: number;
    action: DomActionType;
    nodeType?: number;
    tagName?: string;
    namespaceUri?: string;
    textContent?: string;
    previousSiblingId?: number;
    parentNodeId?: number;
    /** null: the attribute was removed */
    attributes: Record<string, string | null> | undefined;
    attributeNamespaces: Record<string, string> | undefined;
    properties: Record<string, any> | undefined;
}

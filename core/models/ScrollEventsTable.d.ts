import { Database as SqliteDatabase } from 'better-sqlite3';
import SqliteTable from '@stag-org/commons/lib/SqliteTable';
import { IScrollEvent } from '@stag-org/hero-interfaces/IScrollEvent';
export default class ScrollEventsTable extends SqliteTable<IScrollRecord> {
    constructor(db: SqliteDatabase);
    insert(tabId: number, frameId: number, commandId: number, scrollEvent: IScrollEvent): IScrollRecord;
}
export interface IScrollRecord {
    tabId: number;
    frameId: number;
    scrollX: number;
    scrollY: number;
    commandId: number;
    timestamp: number;
}

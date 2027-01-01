import { Database as SqliteDatabase } from 'better-sqlite3';
import SqliteTable from '@stag-org/commons/lib/SqliteTable';
import { FocusEventType, IFocusEvent } from '@stag-org/hero-interfaces/IFocusEvent';

export default class FocusEventsTable extends SqliteTable<IFocusRecord> {
  constructor(db: SqliteDatabase) {
    if (!db.readonly) {
      const columns = db.pragma('table_info(FocusEvents)') as { name: string }[];
      if (columns.length && !columns.some(column => column.name === 'commandId')) {
        db.exec('ALTER TABLE FocusEvents ADD COLUMN commandId INTEGER');
      }
    }
    super(db, 'FocusEvents', [
      ['tabId', 'INTEGER'],
      ['frameId', 'INTEGER'],
      ['event', 'INTEGER'],
      ['targetNodeId', 'INTEGER'],
      ['relatedTargetNodeId', 'INTEGER'],
      ['timestamp', 'DATETIME'],
      ['commandId', 'INTEGER'],
    ]);
  }

  public override all(): IFocusRecord[] {
    const events = super.all();
    // Pre-migration rows have no command association. Replay expects an optional ID.
    for (const event of events) {
      if (event.commandId == null) delete event.commandId;
    }
    return events;
  }

  public insert(
    tabId: number,
    frameId: number,
    commandId: number,
    focusEvent: IFocusEvent,
  ): IFocusRecord {
    const [event, targetNodeId, relatedTargetNodeId, timestamp] = focusEvent;
    const record = [tabId, frameId, event, targetNodeId, relatedTargetNodeId, timestamp, commandId];
    this.queuePendingInsert(record);
    return { tabId, frameId, event, targetNodeId, relatedTargetNodeId, timestamp, commandId };
  }
}

export interface IFocusRecord {
  tabId: number;
  frameId: number;
  event: FocusEventType;
  targetNodeId?: number;
  relatedTargetNodeId?: number;
  timestamp: number;
  commandId?: number;
}

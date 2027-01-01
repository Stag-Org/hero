"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const SqliteTable_1 = __importDefault(require("@stag-org/commons/lib/SqliteTable"));
class FocusEventsTable extends SqliteTable_1.default {
    constructor(db) {
        if (!db.readonly) {
            const columns = db.pragma('table_info(FocusEvents)');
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
    all() {
        const events = super.all();
        // Pre-migration rows have no command association. Replay expects an optional ID.
        for (const event of events) {
            if (event.commandId == null)
                delete event.commandId;
        }
        return events;
    }
    insert(tabId, frameId, commandId, focusEvent) {
        const [event, targetNodeId, relatedTargetNodeId, timestamp] = focusEvent;
        const record = [tabId, frameId, event, targetNodeId, relatedTargetNodeId, timestamp, commandId];
        this.queuePendingInsert(record);
        return { tabId, frameId, event, targetNodeId, relatedTargetNodeId, timestamp, commandId };
    }
}
exports.default = FocusEventsTable;
//# sourceMappingURL=FocusEventsTable.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const SqliteTable_1 = __importDefault(require("@stag-org/commons/lib/SqliteTable"));
class FlowCommandsTable extends SqliteTable_1.default {
    constructor(db) {
        super(db, 'FlowCommands', [
            ['id', 'INTEGER', 'NOT NULL PRIMARY KEY'],
            ['parentId', 'INTEGER'],
            ['tabId', 'INTEGER', 'NOT NULL PRIMARY KEY'],
            ['callsite', 'TEXT'],
        ]);
    }
    insert(handler) {
        this.queuePendingInsert([handler.id, handler.parentId, handler.tabId, handler.callsite]);
    }
}
exports.default = FlowCommandsTable;
//# sourceMappingURL=FlowCommandsTable.js.map
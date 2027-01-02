"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const SqliteTable_1 = __importDefault(require("@stag-org/commons/lib/SqliteTable"));
class FlowHandlersTable extends SqliteTable_1.default {
    constructor(db) {
        super(db, 'FlowHandlers', [
            ['id', 'INTEGER', 'NOT NULL PRIMARY KEY'],
            ['tabId', 'INTEGER', 'NOT NULL PRIMARY KEY'],
            ['name', 'TEXT'],
            ['callsite', 'TEXT'],
        ]);
    }
    insert(handler) {
        this.queuePendingInsert([handler.id, handler.tabId, handler.name, handler.callsite]);
    }
}
exports.default = FlowHandlersTable;
//# sourceMappingURL=FlowHandlersTable.js.map
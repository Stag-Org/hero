"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const SqliteTable_1 = __importDefault(require("@stag-org/commons/lib/SqliteTable"));
const IInteractions_1 = require("@stag-org/unblocked-specification/agent/interact/IInteractions");
class InteractionStepsTable extends SqliteTable_1.default {
    constructor(db) {
        super(db, 'InteractionSteps', [
            ['tabId', 'INTEGER'],
            ['frameId', 'INTEGER'],
            ['commandId', 'INTEGER'],
            ['command', 'TEXT'],
            ['mousePositionX', 'INTEGER'],
            ['mousePositionY', 'INTEGER'],
            ['mousePositionJsPath', 'TEXT'],
            ['mouseButton', 'TEXT'],
            ['simulateOptionClickOnNodeId', 'INTEGER'],
            ['keyboardCommands', 'TEXT'],
            ['keyboardDelayBetween', 'INTEGER'],
            ['keyboardKeyupDelay', 'INTEGER'],
            ['delayMillis', 'INTEGER'],
            ['verification', 'TEXT'],
            ['relativeToScrollOffsetX', 'INTEGER'],
            ['relativeToScrollOffsetY', 'INTEGER'],
            ['startTimestamp', 'DATETIME'],
            ['endTimestamp', 'DATETIME'],
        ]);
    }
    insert(tabId, frameId, commandId, step, startTimestamp, endTimestamp) {
        const mouseXY = (0, IInteractions_1.isMousePositionXY)(step.mousePosition) ? step.mousePosition : null;
        super.queuePendingInsert([
            tabId,
            frameId,
            commandId,
            step.command,
            mouseXY ? mouseXY[0] : null,
            mouseXY ? mouseXY[1] : null,
            !mouseXY ? JSON.stringify(step.mousePosition) : null,
            step.mouseButton,
            step.simulateOptionClickOnNodeId,
            step.keyboardCommands ? JSON.stringify(step.keyboardCommands) : null,
            step.keyboardDelayBetween,
            step.keyboardKeyupDelay,
            step.delayMillis,
            step.verification,
            step.relativeToScrollOffset?.x,
            step.relativeToScrollOffset?.y,
            startTimestamp,
            endTimestamp,
        ]);
    }
}
exports.default = InteractionStepsTable;
//# sourceMappingURL=InteractionStepsTable.js.map
"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SlotableConstantKeys = exports.SlotablePropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
const AwaitedHandler_1 = require("../AwaitedHandler");
const StateMachine_1 = require("../StateMachine");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('Slotable', exports.getState, exports.setState);
class Slotable {
    get assignedSlot() {
        throw new Error('Slotable.assignedSlot getter not implemented');
    }
}
exports.default = Slotable;
exports.SlotablePropertyKeys = ['assignedSlot'];
exports.SlotableConstantKeys = [];
//# sourceMappingURL=Slotable.js.map
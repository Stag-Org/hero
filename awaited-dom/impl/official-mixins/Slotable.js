"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const Slotable_1 = require("../../base/official-mixins/Slotable");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class Slotable extends Slotable_1.default {
    get assignedSlot() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createHTMLSlotElement)(awaitedPath.addProperty(this, 'assignedSlot'), awaitedOptions);
    }
}
exports.default = Slotable;
//# sourceMappingURL=Slotable.js.map
"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const ValidityState_1 = require("../../base/official-klasses/ValidityState");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const ValidityStateBaseClass = (0, ValidityState_1.ValidityStateGenerator)();
class ValidityState extends ValidityStateBaseClass {
}
exports.default = ValidityState;
//# sourceMappingURL=ValidityState.js.map
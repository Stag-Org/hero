"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const TimeRanges_1 = require("../../base/official-klasses/TimeRanges");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const TimeRangesBaseClass = (0, TimeRanges_1.TimeRangesGenerator)();
class TimeRanges extends TimeRangesBaseClass {
}
exports.default = TimeRanges;
//# sourceMappingURL=TimeRanges.js.map
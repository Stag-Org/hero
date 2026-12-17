"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const Location_1 = require("../../base/official-klasses/Location");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const LocationBaseClass = (0, Location_1.LocationGenerator)();
class Location extends LocationBaseClass {
}
exports.default = Location;
//# sourceMappingURL=Location.js.map
"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const DOMImplementation_1 = require("../../base/official-klasses/DOMImplementation");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const DOMImplementationBaseClass = (0, DOMImplementation_1.DOMImplementationGenerator)();
class DOMImplementation extends DOMImplementationBaseClass {
}
exports.default = DOMImplementation;
//# sourceMappingURL=DOMImplementation.js.map
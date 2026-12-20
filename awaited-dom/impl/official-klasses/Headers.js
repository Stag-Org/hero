"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const Headers_1 = require("../../base/official-klasses/Headers");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HeadersBaseClass = (0, Headers_1.HeadersGenerator)();
class Headers extends HeadersBaseClass {
}
exports.default = Headers;
//# sourceMappingURL=Headers.js.map
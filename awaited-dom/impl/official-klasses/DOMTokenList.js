"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const DOMTokenList_1 = require("../../base/official-klasses/DOMTokenList");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const DOMTokenListBaseClass = (0, DOMTokenList_1.DOMTokenListGenerator)();
class DOMTokenList extends DOMTokenListBaseClass {
}
exports.default = DOMTokenList;
//# sourceMappingURL=DOMTokenList.js.map
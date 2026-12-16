"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLSlotElementIsolate_1 = require("../../base/isolate-mixins/HTMLSlotElementIsolate");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class HTMLSlotElementIsolate extends HTMLSlotElementIsolate_1.default {
}
exports.default = HTMLSlotElementIsolate;
//# sourceMappingURL=HTMLSlotElementIsolate.js.map
"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLBaseElementIsolate_1 = require("../../base/isolate-mixins/HTMLBaseElementIsolate");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class HTMLBaseElementIsolate extends HTMLBaseElementIsolate_1.default {
}
exports.default = HTMLBaseElementIsolate;
//# sourceMappingURL=HTMLBaseElementIsolate.js.map
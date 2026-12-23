"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLDataElementIsolate_1 = require("../../base/isolate-mixins/HTMLDataElementIsolate");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class HTMLDataElementIsolate extends HTMLDataElementIsolate_1.default {
}
exports.default = HTMLDataElementIsolate;
//# sourceMappingURL=HTMLDataElementIsolate.js.map
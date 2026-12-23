"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLMetaElementIsolate_1 = require("../../base/isolate-mixins/HTMLMetaElementIsolate");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class HTMLMetaElementIsolate extends HTMLMetaElementIsolate_1.default {
}
exports.default = HTMLMetaElementIsolate;
//# sourceMappingURL=HTMLMetaElementIsolate.js.map
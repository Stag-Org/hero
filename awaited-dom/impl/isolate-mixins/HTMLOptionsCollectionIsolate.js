"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLOptionsCollectionIsolate_1 = require("../../base/isolate-mixins/HTMLOptionsCollectionIsolate");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class HTMLOptionsCollectionIsolate extends HTMLOptionsCollectionIsolate_1.default {
}
exports.default = HTMLOptionsCollectionIsolate;
//# sourceMappingURL=HTMLOptionsCollectionIsolate.js.map
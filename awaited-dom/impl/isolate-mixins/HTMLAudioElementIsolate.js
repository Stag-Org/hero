"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLAudioElementIsolate_1 = require("../../base/isolate-mixins/HTMLAudioElementIsolate");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class HTMLAudioElementIsolate extends HTMLAudioElementIsolate_1.default {
}
exports.default = HTMLAudioElementIsolate;
//# sourceMappingURL=HTMLAudioElementIsolate.js.map
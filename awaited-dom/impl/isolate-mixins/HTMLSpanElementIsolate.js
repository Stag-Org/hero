"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLSpanElementIsolate_1 = __importDefault(require("../../base/isolate-mixins/HTMLSpanElementIsolate"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
class HTMLSpanElementIsolate extends HTMLSpanElementIsolate_1.default {
}
exports.default = HTMLSpanElementIsolate;
//# sourceMappingURL=HTMLSpanElementIsolate.js.map
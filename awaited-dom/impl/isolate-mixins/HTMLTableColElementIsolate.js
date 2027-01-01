"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLTableColElementIsolate_1 = __importDefault(require("../../base/isolate-mixins/HTMLTableColElementIsolate"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
class HTMLTableColElementIsolate extends HTMLTableColElementIsolate_1.default {
}
exports.default = HTMLTableColElementIsolate;
//# sourceMappingURL=HTMLTableColElementIsolate.js.map
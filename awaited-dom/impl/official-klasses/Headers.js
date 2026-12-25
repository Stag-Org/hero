"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const Headers_1 = require("../../base/official-klasses/Headers");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HeadersBaseClass = (0, Headers_1.HeadersGenerator)();
class Headers extends HeadersBaseClass {
}
exports.default = Headers;
//# sourceMappingURL=Headers.js.map
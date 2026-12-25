"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const DOMImplementation_1 = require("../../base/official-klasses/DOMImplementation");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const DOMImplementationBaseClass = (0, DOMImplementation_1.DOMImplementationGenerator)();
class DOMImplementation extends DOMImplementationBaseClass {
}
exports.default = DOMImplementation;
//# sourceMappingURL=DOMImplementation.js.map
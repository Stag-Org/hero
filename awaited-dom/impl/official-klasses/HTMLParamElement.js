"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLParamElement_1 = require("../../base/official-klasses/HTMLParamElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLParamElementBaseClass = (0, HTMLParamElement_1.HTMLParamElementGenerator)(HTMLElement_1.default);
class HTMLParamElement extends HTMLParamElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLParamElement;
//# sourceMappingURL=HTMLParamElement.js.map
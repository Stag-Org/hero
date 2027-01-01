"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLSourceElement_1 = require("../../base/official-klasses/HTMLSourceElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLSourceElementBaseClass = (0, HTMLSourceElement_1.HTMLSourceElementGenerator)(HTMLElement_1.default);
class HTMLSourceElement extends HTMLSourceElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLSourceElement;
//# sourceMappingURL=HTMLSourceElement.js.map
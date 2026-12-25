"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLModElement_1 = require("../../base/official-klasses/HTMLModElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLModElementBaseClass = (0, HTMLModElement_1.HTMLModElementGenerator)(HTMLElement_1.default);
class HTMLModElement extends HTMLModElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLModElement;
//# sourceMappingURL=HTMLModElement.js.map
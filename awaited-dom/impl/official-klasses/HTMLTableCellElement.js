"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLTableCellElement_1 = require("../../base/official-klasses/HTMLTableCellElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLTableCellElementBaseClass = (0, HTMLTableCellElement_1.HTMLTableCellElementGenerator)(HTMLElement_1.default);
class HTMLTableCellElement extends HTMLTableCellElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLTableCellElement;
//# sourceMappingURL=HTMLTableCellElement.js.map
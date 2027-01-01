"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLDialogElement_1 = require("../../base/official-klasses/HTMLDialogElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLDialogElementBaseClass = (0, HTMLDialogElement_1.HTMLDialogElementGenerator)(HTMLElement_1.default);
class HTMLDialogElement extends HTMLDialogElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLDialogElement;
//# sourceMappingURL=HTMLDialogElement.js.map
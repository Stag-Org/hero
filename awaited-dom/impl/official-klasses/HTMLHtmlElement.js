"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLHtmlElement_1 = require("../../base/official-klasses/HTMLHtmlElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLHtmlElementBaseClass = (0, HTMLHtmlElement_1.HTMLHtmlElementGenerator)(HTMLElement_1.default);
class HTMLHtmlElement extends HTMLHtmlElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLHtmlElement;
//# sourceMappingURL=HTMLHtmlElement.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLParagraphElement_1 = require("../../base/official-klasses/HTMLParagraphElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLParagraphElementBaseClass = (0, HTMLParagraphElement_1.HTMLParagraphElementGenerator)(HTMLElement_1.default);
class HTMLParagraphElement extends HTMLParagraphElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLParagraphElement;
//# sourceMappingURL=HTMLParagraphElement.js.map
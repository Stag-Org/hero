"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLQuoteElement_1 = require("../../base/official-klasses/HTMLQuoteElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLQuoteElementBaseClass = (0, HTMLQuoteElement_1.HTMLQuoteElementGenerator)(HTMLElement_1.default);
class HTMLQuoteElement extends HTMLQuoteElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLQuoteElement;
//# sourceMappingURL=HTMLQuoteElement.js.map
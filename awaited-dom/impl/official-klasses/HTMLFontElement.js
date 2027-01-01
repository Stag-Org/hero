"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLFontElement_1 = require("../../base/official-klasses/HTMLFontElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLFontElementBaseClass = (0, HTMLFontElement_1.HTMLFontElementGenerator)(HTMLElement_1.default);
class HTMLFontElement extends HTMLFontElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLFontElement;
//# sourceMappingURL=HTMLFontElement.js.map
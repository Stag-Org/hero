"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLEmbedElement_1 = require("../../base/official-klasses/HTMLEmbedElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLEmbedElementBaseClass = (0, HTMLEmbedElement_1.HTMLEmbedElementGenerator)(HTMLElement_1.default);
class HTMLEmbedElement extends HTMLEmbedElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLEmbedElement;
//# sourceMappingURL=HTMLEmbedElement.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLStyleElement_1 = require("../../base/official-klasses/HTMLStyleElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
const LinkStyle_1 = __importDefault(require("../official-mixins/LinkStyle"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLStyleElementBaseClass = (0, HTMLStyleElement_1.HTMLStyleElementGenerator)(HTMLElement_1.default, LinkStyle_1.default);
class HTMLStyleElement extends HTMLStyleElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLStyleElement;
//# sourceMappingURL=HTMLStyleElement.js.map
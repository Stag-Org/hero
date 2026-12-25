"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLDivElement_1 = require("../../base/official-klasses/HTMLDivElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLDivElementBaseClass = (0, HTMLDivElement_1.HTMLDivElementGenerator)(HTMLElement_1.default);
class HTMLDivElement extends HTMLDivElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLDivElement;
//# sourceMappingURL=HTMLDivElement.js.map
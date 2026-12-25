"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLTableColElement_1 = require("../../base/official-klasses/HTMLTableColElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLTableColElementBaseClass = (0, HTMLTableColElement_1.HTMLTableColElementGenerator)(HTMLElement_1.default);
class HTMLTableColElement extends HTMLTableColElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLTableColElement;
//# sourceMappingURL=HTMLTableColElement.js.map
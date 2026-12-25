"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLDataElement_1 = require("../../base/official-klasses/HTMLDataElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLDataElementBaseClass = (0, HTMLDataElement_1.HTMLDataElementGenerator)(HTMLElement_1.default);
class HTMLDataElement extends HTMLDataElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLDataElement;
//# sourceMappingURL=HTMLDataElement.js.map
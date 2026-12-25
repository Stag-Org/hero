"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLFrameSetElement_1 = require("../../base/official-klasses/HTMLFrameSetElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLFrameSetElementBaseClass = (0, HTMLFrameSetElement_1.HTMLFrameSetElementGenerator)(HTMLElement_1.default);
class HTMLFrameSetElement extends HTMLFrameSetElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLFrameSetElement;
//# sourceMappingURL=HTMLFrameSetElement.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLDirectoryElement_1 = require("../../base/official-klasses/HTMLDirectoryElement");
const HTMLElement_1 = __importDefault(require("./HTMLElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLDirectoryElementBaseClass = (0, HTMLDirectoryElement_1.HTMLDirectoryElementGenerator)(HTMLElement_1.default);
class HTMLDirectoryElement extends HTMLDirectoryElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLDirectoryElement;
//# sourceMappingURL=HTMLDirectoryElement.js.map
"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLSlotElement_1 = require("../../base/official-klasses/HTMLSlotElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLSlotElementBaseClass = (0, HTMLSlotElement_1.HTMLSlotElementGenerator)(HTMLElement_1.default);
class HTMLSlotElement extends HTMLSlotElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLSlotElement;
//# sourceMappingURL=HTMLSlotElement.js.map
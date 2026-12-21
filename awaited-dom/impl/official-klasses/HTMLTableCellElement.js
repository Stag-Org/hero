"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLTableCellElement_1 = require("../../base/official-klasses/HTMLTableCellElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLTableCellElementBaseClass = (0, HTMLTableCellElement_1.HTMLTableCellElementGenerator)(HTMLElement_1.default);
class HTMLTableCellElement extends HTMLTableCellElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLTableCellElement;
//# sourceMappingURL=HTMLTableCellElement.js.map
"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLDialogElement_1 = require("../../base/official-klasses/HTMLDialogElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLDialogElementBaseClass = (0, HTMLDialogElement_1.HTMLDialogElementGenerator)(HTMLElement_1.default);
class HTMLDialogElement extends HTMLDialogElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLDialogElement;
//# sourceMappingURL=HTMLDialogElement.js.map
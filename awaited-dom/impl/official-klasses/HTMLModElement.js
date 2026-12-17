"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLModElement_1 = require("../../base/official-klasses/HTMLModElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLModElementBaseClass = (0, HTMLModElement_1.HTMLModElementGenerator)(HTMLElement_1.default);
class HTMLModElement extends HTMLModElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLModElement;
//# sourceMappingURL=HTMLModElement.js.map
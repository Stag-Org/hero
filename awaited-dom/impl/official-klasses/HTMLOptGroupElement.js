"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLOptGroupElement_1 = require("../../base/official-klasses/HTMLOptGroupElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLOptGroupElementBaseClass = (0, HTMLOptGroupElement_1.HTMLOptGroupElementGenerator)(HTMLElement_1.default);
class HTMLOptGroupElement extends HTMLOptGroupElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLOptGroupElement;
//# sourceMappingURL=HTMLOptGroupElement.js.map
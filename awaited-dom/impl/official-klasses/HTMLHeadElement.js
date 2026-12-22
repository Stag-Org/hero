"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLHeadElement_1 = require("../../base/official-klasses/HTMLHeadElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLHeadElementBaseClass = (0, HTMLHeadElement_1.HTMLHeadElementGenerator)(HTMLElement_1.default);
class HTMLHeadElement extends HTMLHeadElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLHeadElement;
//# sourceMappingURL=HTMLHeadElement.js.map
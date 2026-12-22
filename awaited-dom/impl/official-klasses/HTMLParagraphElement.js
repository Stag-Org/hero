"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLParagraphElement_1 = require("../../base/official-klasses/HTMLParagraphElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLParagraphElementBaseClass = (0, HTMLParagraphElement_1.HTMLParagraphElementGenerator)(HTMLElement_1.default);
class HTMLParagraphElement extends HTMLParagraphElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLParagraphElement;
//# sourceMappingURL=HTMLParagraphElement.js.map
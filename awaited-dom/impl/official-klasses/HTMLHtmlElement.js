"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLHtmlElement_1 = require("../../base/official-klasses/HTMLHtmlElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLHtmlElementBaseClass = (0, HTMLHtmlElement_1.HTMLHtmlElementGenerator)(HTMLElement_1.default);
class HTMLHtmlElement extends HTMLHtmlElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLHtmlElement;
//# sourceMappingURL=HTMLHtmlElement.js.map
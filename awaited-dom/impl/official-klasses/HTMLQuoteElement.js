"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLQuoteElement_1 = require("../../base/official-klasses/HTMLQuoteElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLQuoteElementBaseClass = (0, HTMLQuoteElement_1.HTMLQuoteElementGenerator)(HTMLElement_1.default);
class HTMLQuoteElement extends HTMLQuoteElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLQuoteElement;
//# sourceMappingURL=HTMLQuoteElement.js.map
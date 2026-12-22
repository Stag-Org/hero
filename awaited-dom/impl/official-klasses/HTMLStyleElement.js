"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLStyleElement_1 = require("../../base/official-klasses/HTMLStyleElement");
const HTMLElement_1 = require("./HTMLElement");
const LinkStyle_1 = require("../official-mixins/LinkStyle");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLStyleElementBaseClass = (0, HTMLStyleElement_1.HTMLStyleElementGenerator)(HTMLElement_1.default, LinkStyle_1.default);
class HTMLStyleElement extends HTMLStyleElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLStyleElement;
//# sourceMappingURL=HTMLStyleElement.js.map
"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLTableCaptionElement_1 = require("../../base/official-klasses/HTMLTableCaptionElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLTableCaptionElementBaseClass = (0, HTMLTableCaptionElement_1.HTMLTableCaptionElementGenerator)(HTMLElement_1.default);
class HTMLTableCaptionElement extends HTMLTableCaptionElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLTableCaptionElement;
//# sourceMappingURL=HTMLTableCaptionElement.js.map
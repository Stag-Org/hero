"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLFontElement_1 = require("../../base/official-klasses/HTMLFontElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLFontElementBaseClass = (0, HTMLFontElement_1.HTMLFontElementGenerator)(HTMLElement_1.default);
class HTMLFontElement extends HTMLFontElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLFontElement;
//# sourceMappingURL=HTMLFontElement.js.map
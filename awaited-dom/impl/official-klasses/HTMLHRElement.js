"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLHRElement_1 = require("../../base/official-klasses/HTMLHRElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLHRElementBaseClass = (0, HTMLHRElement_1.HTMLHRElementGenerator)(HTMLElement_1.default);
class HTMLHRElement extends HTMLHRElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLHRElement;
//# sourceMappingURL=HTMLHRElement.js.map
"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLDataElement_1 = require("../../base/official-klasses/HTMLDataElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLDataElementBaseClass = (0, HTMLDataElement_1.HTMLDataElementGenerator)(HTMLElement_1.default);
class HTMLDataElement extends HTMLDataElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLDataElement;
//# sourceMappingURL=HTMLDataElement.js.map
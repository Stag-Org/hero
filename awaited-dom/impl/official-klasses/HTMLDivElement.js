"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLDivElement_1 = require("../../base/official-klasses/HTMLDivElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLDivElementBaseClass = (0, HTMLDivElement_1.HTMLDivElementGenerator)(HTMLElement_1.default);
class HTMLDivElement extends HTMLDivElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLDivElement;
//# sourceMappingURL=HTMLDivElement.js.map
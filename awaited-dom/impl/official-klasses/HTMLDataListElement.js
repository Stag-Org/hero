"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLDataListElement_1 = require("../../base/official-klasses/HTMLDataListElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLDataListElementBaseClass = (0, HTMLDataListElement_1.HTMLDataListElementGenerator)(HTMLElement_1.default);
class HTMLDataListElement extends HTMLDataListElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLDataListElement;
//# sourceMappingURL=HTMLDataListElement.js.map
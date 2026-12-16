"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLBaseElement_1 = require("../../base/official-klasses/HTMLBaseElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLBaseElementBaseClass = (0, HTMLBaseElement_1.HTMLBaseElementGenerator)(HTMLElement_1.default);
class HTMLBaseElement extends HTMLBaseElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLBaseElement;
//# sourceMappingURL=HTMLBaseElement.js.map
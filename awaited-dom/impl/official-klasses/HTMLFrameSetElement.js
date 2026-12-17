"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLFrameSetElement_1 = require("../../base/official-klasses/HTMLFrameSetElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLFrameSetElementBaseClass = (0, HTMLFrameSetElement_1.HTMLFrameSetElementGenerator)(HTMLElement_1.default);
class HTMLFrameSetElement extends HTMLFrameSetElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLFrameSetElement;
//# sourceMappingURL=HTMLFrameSetElement.js.map
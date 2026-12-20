"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLMetaElement_1 = require("../../base/official-klasses/HTMLMetaElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLMetaElementBaseClass = (0, HTMLMetaElement_1.HTMLMetaElementGenerator)(HTMLElement_1.default);
class HTMLMetaElement extends HTMLMetaElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLMetaElement;
//# sourceMappingURL=HTMLMetaElement.js.map
"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLDirectoryElement_1 = require("../../base/official-klasses/HTMLDirectoryElement");
const HTMLElement_1 = require("./HTMLElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLDirectoryElementBaseClass = (0, HTMLDirectoryElement_1.HTMLDirectoryElementGenerator)(HTMLElement_1.default);
class HTMLDirectoryElement extends HTMLDirectoryElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLDirectoryElement;
//# sourceMappingURL=HTMLDirectoryElement.js.map
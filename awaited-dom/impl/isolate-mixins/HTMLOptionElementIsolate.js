"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLOptionElementIsolate_1 = require("../../base/isolate-mixins/HTMLOptionElementIsolate");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class HTMLOptionElementIsolate extends HTMLOptionElementIsolate_1.default {
    get form() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createHTMLFormElement)(awaitedPath.addProperty(this, 'form'), awaitedOptions);
    }
}
exports.default = HTMLOptionElementIsolate;
//# sourceMappingURL=HTMLOptionElementIsolate.js.map
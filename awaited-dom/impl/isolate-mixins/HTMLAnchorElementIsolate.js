"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLAnchorElementIsolate_1 = require("../../base/isolate-mixins/HTMLAnchorElementIsolate");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class HTMLAnchorElementIsolate extends HTMLAnchorElementIsolate_1.default {
    get relList() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createDOMTokenList)(awaitedPath.addProperty(this, 'relList'), awaitedOptions);
    }
}
exports.default = HTMLAnchorElementIsolate;
//# sourceMappingURL=HTMLAnchorElementIsolate.js.map
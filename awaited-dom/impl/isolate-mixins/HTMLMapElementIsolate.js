"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLMapElementIsolate_1 = require("../../base/isolate-mixins/HTMLMapElementIsolate");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class HTMLMapElementIsolate extends HTMLMapElementIsolate_1.default {
    get areas() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperHTMLCollection)(awaitedPath.addProperty(this, 'areas'), awaitedOptions);
    }
}
exports.default = HTMLMapElementIsolate;
//# sourceMappingURL=HTMLMapElementIsolate.js.map
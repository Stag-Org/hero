"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const AttrIsolate_1 = require("../../base/isolate-mixins/AttrIsolate");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class AttrIsolate extends AttrIsolate_1.default {
    get ownerElement() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperElement)(awaitedPath.addProperty(this, 'ownerElement'), awaitedOptions);
    }
}
exports.default = AttrIsolate;
//# sourceMappingURL=AttrIsolate.js.map
"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const NonElementParentNode_1 = require("../../base/official-mixins/NonElementParentNode");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class NonElementParentNode extends NonElementParentNode_1.default {
    getElementById(elementId) {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperElement)(awaitedPath.addMethod(this, 'getElementById', elementId), awaitedOptions);
    }
}
exports.default = NonElementParentNode;
//# sourceMappingURL=NonElementParentNode.js.map
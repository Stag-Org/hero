"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const NonDocumentTypeChildNode_1 = require("../../base/official-mixins/NonDocumentTypeChildNode");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class NonDocumentTypeChildNode extends NonDocumentTypeChildNode_1.default {
    get nextElementSibling() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperElement)(awaitedPath.addProperty(this, 'nextElementSibling'), awaitedOptions);
    }
    get previousElementSibling() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperElement)(awaitedPath.addProperty(this, 'previousElementSibling'), awaitedOptions);
    }
}
exports.default = NonDocumentTypeChildNode;
//# sourceMappingURL=NonDocumentTypeChildNode.js.map
"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const NodeList_1 = require("../../base/official-klasses/NodeList");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const NodeListBaseClass = (0, NodeList_1.NodeListGenerator)();
class NodeList extends NodeListBaseClass {
    item(index) {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperNode)(awaitedPath.addMethod(this, 'item', index), awaitedOptions);
    }
}
exports.default = NodeList;
//# sourceMappingURL=NodeList.js.map
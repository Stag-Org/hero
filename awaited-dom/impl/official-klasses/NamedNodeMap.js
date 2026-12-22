"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const NamedNodeMap_1 = require("../../base/official-klasses/NamedNodeMap");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const NamedNodeMapBaseClass = (0, NamedNodeMap_1.NamedNodeMapGenerator)();
class NamedNodeMap extends NamedNodeMapBaseClass {
}
exports.default = NamedNodeMap;
//# sourceMappingURL=NamedNodeMap.js.map
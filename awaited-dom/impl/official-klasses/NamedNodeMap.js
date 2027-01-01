"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const NamedNodeMap_1 = require("../../base/official-klasses/NamedNodeMap");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const NamedNodeMapBaseClass = (0, NamedNodeMap_1.NamedNodeMapGenerator)();
class NamedNodeMap extends NamedNodeMapBaseClass {
}
exports.default = NamedNodeMap;
//# sourceMappingURL=NamedNodeMap.js.map
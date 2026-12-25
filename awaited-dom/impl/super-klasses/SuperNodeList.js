"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const SuperNodeList_1 = require("../../base/super-klasses/SuperNodeList");
const create_1 = require("../create");
const NodeListIsolate_1 = __importDefault(require("../isolate-mixins/NodeListIsolate"));
const RadioNodeListIsolate_1 = __importDefault(require("../isolate-mixins/RadioNodeListIsolate"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const SuperNodeListBaseClass = (0, SuperNodeList_1.SuperNodeListGenerator)(NodeListIsolate_1.default, RadioNodeListIsolate_1.default);
class SuperNodeList extends SuperNodeListBaseClass {
    constructor() {
        super();
    }
    // methods
    item(index) {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createSuperNode)(awaitedPath.addMethod(this, 'item', index), awaitedOptions);
    }
}
exports.default = SuperNodeList;
//# sourceMappingURL=SuperNodeList.js.map
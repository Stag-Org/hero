"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const RadioNodeList_1 = require("../../base/official-klasses/RadioNodeList");
const NodeList_1 = __importDefault(require("./NodeList"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const RadioNodeListBaseClass = (0, RadioNodeList_1.RadioNodeListGenerator)(NodeList_1.default);
class RadioNodeList extends RadioNodeListBaseClass {
    constructor() {
        super();
    }
}
exports.default = RadioNodeList;
//# sourceMappingURL=RadioNodeList.js.map
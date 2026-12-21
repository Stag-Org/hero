"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const RadioNodeList_1 = require("../../base/official-klasses/RadioNodeList");
const NodeList_1 = require("./NodeList");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const RadioNodeListBaseClass = (0, RadioNodeList_1.RadioNodeListGenerator)(NodeList_1.default);
class RadioNodeList extends RadioNodeListBaseClass {
    constructor() {
        super();
    }
}
exports.default = RadioNodeList;
//# sourceMappingURL=RadioNodeList.js.map
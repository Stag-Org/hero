"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const SuperText_1 = require("../../base/super-klasses/SuperText");
const CharacterDataIsolate_1 = require("../isolate-mixins/CharacterDataIsolate");
const NodeIsolate_1 = require("../isolate-mixins/NodeIsolate");
const NonDocumentTypeChildNode_1 = require("../official-mixins/NonDocumentTypeChildNode");
const Slotable_1 = require("../official-mixins/Slotable");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const SuperTextBaseClass = (0, SuperText_1.SuperTextGenerator)(CharacterDataIsolate_1.default, NodeIsolate_1.default, NonDocumentTypeChildNode_1.default, Slotable_1.default);
class SuperText extends SuperTextBaseClass {
    constructor(_data) {
        super(_data);
    }
}
exports.default = SuperText;
//# sourceMappingURL=SuperText.js.map
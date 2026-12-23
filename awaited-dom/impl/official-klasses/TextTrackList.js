"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const TextTrackList_1 = require("../../base/official-klasses/TextTrackList");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const TextTrackListBaseClass = (0, TextTrackList_1.TextTrackListGenerator)();
class TextTrackList extends TextTrackListBaseClass {
}
exports.default = TextTrackList;
//# sourceMappingURL=TextTrackList.js.map
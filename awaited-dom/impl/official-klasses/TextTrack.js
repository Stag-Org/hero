"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const TextTrack_1 = require("../../base/official-klasses/TextTrack");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const TextTrackBaseClass = (0, TextTrack_1.TextTrackGenerator)();
class TextTrack extends TextTrackBaseClass {
}
exports.default = TextTrack;
//# sourceMappingURL=TextTrack.js.map
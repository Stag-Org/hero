"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const MediaList_1 = require("../../base/official-klasses/MediaList");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const MediaListBaseClass = (0, MediaList_1.MediaListGenerator)();
class MediaList extends MediaListBaseClass {
}
exports.default = MediaList;
//# sourceMappingURL=MediaList.js.map
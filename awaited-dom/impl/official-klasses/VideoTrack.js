"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const VideoTrack_1 = require("../../base/official-klasses/VideoTrack");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const VideoTrackBaseClass = (0, VideoTrack_1.VideoTrackGenerator)();
class VideoTrack extends VideoTrackBaseClass {
}
exports.default = VideoTrack;
//# sourceMappingURL=VideoTrack.js.map
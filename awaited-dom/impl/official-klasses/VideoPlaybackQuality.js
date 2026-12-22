"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const VideoPlaybackQuality_1 = require("../../base/official-klasses/VideoPlaybackQuality");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const VideoPlaybackQualityBaseClass = (0, VideoPlaybackQuality_1.VideoPlaybackQualityGenerator)();
class VideoPlaybackQuality extends VideoPlaybackQualityBaseClass {
}
exports.default = VideoPlaybackQuality;
//# sourceMappingURL=VideoPlaybackQuality.js.map
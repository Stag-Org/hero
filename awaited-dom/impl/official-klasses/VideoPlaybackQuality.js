"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const VideoPlaybackQuality_1 = require("../../base/official-klasses/VideoPlaybackQuality");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const VideoPlaybackQualityBaseClass = (0, VideoPlaybackQuality_1.VideoPlaybackQualityGenerator)();
class VideoPlaybackQuality extends VideoPlaybackQualityBaseClass {
}
exports.default = VideoPlaybackQuality;
//# sourceMappingURL=VideoPlaybackQuality.js.map
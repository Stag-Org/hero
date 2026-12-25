"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const VideoTrack_1 = require("../../base/official-klasses/VideoTrack");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const VideoTrackBaseClass = (0, VideoTrack_1.VideoTrackGenerator)();
class VideoTrack extends VideoTrackBaseClass {
}
exports.default = VideoTrack;
//# sourceMappingURL=VideoTrack.js.map
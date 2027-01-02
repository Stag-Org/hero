"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const MediaList_1 = require("../../base/official-klasses/MediaList");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const MediaListBaseClass = (0, MediaList_1.MediaListGenerator)();
class MediaList extends MediaListBaseClass {
}
exports.default = MediaList;
//# sourceMappingURL=MediaList.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const TextTrackList_1 = require("../../base/official-klasses/TextTrackList");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const TextTrackListBaseClass = (0, TextTrackList_1.TextTrackListGenerator)();
class TextTrackList extends TextTrackListBaseClass {
}
exports.default = TextTrackList;
//# sourceMappingURL=TextTrackList.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const HTMLAudioElement_1 = require("../../base/official-klasses/HTMLAudioElement");
const HTMLMediaElement_1 = __importDefault(require("./HTMLMediaElement"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const HTMLAudioElementBaseClass = (0, HTMLAudioElement_1.HTMLAudioElementGenerator)(HTMLMediaElement_1.default);
class HTMLAudioElement extends HTMLAudioElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLAudioElement;
//# sourceMappingURL=HTMLAudioElement.js.map
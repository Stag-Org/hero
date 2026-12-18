"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLAudioElement_1 = require("../../base/official-klasses/HTMLAudioElement");
const HTMLMediaElement_1 = require("./HTMLMediaElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLAudioElementBaseClass = (0, HTMLAudioElement_1.HTMLAudioElementGenerator)(HTMLMediaElement_1.default);
class HTMLAudioElement extends HTMLAudioElementBaseClass {
    constructor() {
        super();
    }
}
exports.default = HTMLAudioElement;
//# sourceMappingURL=HTMLAudioElement.js.map
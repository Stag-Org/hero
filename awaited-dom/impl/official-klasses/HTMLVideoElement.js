"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLVideoElement_1 = require("../../base/official-klasses/HTMLVideoElement");
const create_1 = require("../create");
const HTMLMediaElement_1 = require("./HTMLMediaElement");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const HTMLVideoElementBaseClass = (0, HTMLVideoElement_1.HTMLVideoElementGenerator)(HTMLMediaElement_1.default);
class HTMLVideoElement extends HTMLVideoElementBaseClass {
    constructor() {
        super();
    }
    // methods
    getVideoPlaybackQuality() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createVideoPlaybackQuality)(awaitedPath.addMethod(this, 'getVideoPlaybackQuality'), awaitedOptions);
    }
}
exports.default = HTMLVideoElement;
//# sourceMappingURL=HTMLVideoElement.js.map
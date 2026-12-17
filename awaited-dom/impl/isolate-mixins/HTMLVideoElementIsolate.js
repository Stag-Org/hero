"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const HTMLVideoElementIsolate_1 = require("../../base/isolate-mixins/HTMLVideoElementIsolate");
const create_1 = require("../create");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
class HTMLVideoElementIsolate extends HTMLVideoElementIsolate_1.default {
    getVideoPlaybackQuality() {
        const { awaitedPath, awaitedOptions } = (0, exports.getState)(this);
        return (0, create_1.createVideoPlaybackQuality)(awaitedPath.addMethod(this, 'getVideoPlaybackQuality'), awaitedOptions);
    }
}
exports.default = HTMLVideoElementIsolate;
//# sourceMappingURL=HTMLVideoElementIsolate.js.map
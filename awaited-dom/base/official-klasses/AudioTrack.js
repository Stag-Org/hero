"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AudioTrackConstantKeys = exports.AudioTrackPropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.AudioTrackGenerator = AudioTrackGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('AudioTrack', exports.getState, exports.setState);
function AudioTrackGenerator() {
    return class AudioTrack {
        constructor() {
        }
        // properties
        get enabled() {
            return exports.awaitedHandler.getProperty(this, 'enabled', false);
        }
        get id() {
            return exports.awaitedHandler.getProperty(this, 'id', false);
        }
        get kind() {
            return exports.awaitedHandler.getProperty(this, 'kind', false);
        }
        get label() {
            return exports.awaitedHandler.getProperty(this, 'label', false);
        }
        get language() {
            return exports.awaitedHandler.getProperty(this, 'language', false);
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.AudioTrackPropertyKeys, exports.AudioTrackConstantKeys);
        }
    };
}
exports.AudioTrackPropertyKeys = ['enabled', 'id', 'kind', 'label', 'language'];
exports.AudioTrackConstantKeys = [];
//# sourceMappingURL=AudioTrack.js.map
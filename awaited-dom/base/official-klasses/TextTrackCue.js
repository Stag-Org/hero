"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.TextTrackCueConstantKeys = exports.TextTrackCuePropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.TextTrackCueGenerator = TextTrackCueGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('TextTrackCue', exports.getState, exports.setState);
function TextTrackCueGenerator() {
    return class TextTrackCue {
        constructor() {
        }
        // properties
        get endTime() {
            return exports.awaitedHandler.getProperty(this, 'endTime', false);
        }
        get id() {
            return exports.awaitedHandler.getProperty(this, 'id', false);
        }
        get pauseOnExit() {
            return exports.awaitedHandler.getProperty(this, 'pauseOnExit', false);
        }
        get startTime() {
            return exports.awaitedHandler.getProperty(this, 'startTime', false);
        }
        get track() {
            throw new Error('TextTrackCue.track getter not implemented');
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.TextTrackCuePropertyKeys, exports.TextTrackCueConstantKeys);
        }
    };
}
exports.TextTrackCuePropertyKeys = ['endTime', 'id', 'pauseOnExit', 'startTime', 'track'];
exports.TextTrackCueConstantKeys = [];
//# sourceMappingURL=TextTrackCue.js.map
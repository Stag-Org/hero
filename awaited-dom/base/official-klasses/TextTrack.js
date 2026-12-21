"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.TextTrackConstantKeys = exports.TextTrackPropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.TextTrackGenerator = TextTrackGenerator;
const AwaitedHandler_1 = require("../AwaitedHandler");
const inspectInstanceProperties_1 = require("../inspectInstanceProperties");
const StateMachine_1 = require("../StateMachine");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
exports.awaitedHandler = new AwaitedHandler_1.default('TextTrack', exports.getState, exports.setState);
function TextTrackGenerator() {
    return class TextTrack {
        constructor() {
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.TextTrackPropertyKeys, exports.TextTrackConstantKeys);
        }
    };
}
exports.TextTrackPropertyKeys = [];
exports.TextTrackConstantKeys = [];
//# sourceMappingURL=TextTrack.js.map
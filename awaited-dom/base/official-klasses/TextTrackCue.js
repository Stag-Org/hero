"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TextTrackCueConstantKeys = exports.TextTrackCuePropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.TextTrackCueGenerator = TextTrackCueGenerator;
const AwaitedHandler_1 = __importDefault(require("../AwaitedHandler"));
const inspectInstanceProperties_1 = __importDefault(require("../inspectInstanceProperties"));
const StateMachine_1 = __importDefault(require("../StateMachine"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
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
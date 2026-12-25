"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TextTrackConstantKeys = exports.TextTrackPropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.TextTrackGenerator = TextTrackGenerator;
const AwaitedHandler_1 = __importDefault(require("../AwaitedHandler"));
const inspectInstanceProperties_1 = __importDefault(require("../inspectInstanceProperties"));
const StateMachine_1 = __importDefault(require("../StateMachine"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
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
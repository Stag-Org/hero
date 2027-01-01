"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ValidityStateConstantKeys = exports.ValidityStatePropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.ValidityStateGenerator = ValidityStateGenerator;
const AwaitedHandler_1 = __importDefault(require("../AwaitedHandler"));
const inspectInstanceProperties_1 = __importDefault(require("../inspectInstanceProperties"));
const StateMachine_1 = __importDefault(require("../StateMachine"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
exports.awaitedHandler = new AwaitedHandler_1.default('ValidityState', exports.getState, exports.setState);
function ValidityStateGenerator() {
    return class ValidityState {
        constructor() {
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.ValidityStatePropertyKeys, exports.ValidityStateConstantKeys);
        }
    };
}
exports.ValidityStatePropertyKeys = [];
exports.ValidityStateConstantKeys = [];
//# sourceMappingURL=ValidityState.js.map
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DOMImplementationConstantKeys = exports.DOMImplementationPropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.DOMImplementationGenerator = DOMImplementationGenerator;
const AwaitedHandler_1 = __importDefault(require("../AwaitedHandler"));
const inspectInstanceProperties_1 = __importDefault(require("../inspectInstanceProperties"));
const StateMachine_1 = __importDefault(require("../StateMachine"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
exports.awaitedHandler = new AwaitedHandler_1.default('DOMImplementation', exports.getState, exports.setState);
function DOMImplementationGenerator() {
    return class DOMImplementation {
        constructor() {
        }
        // methods
        hasFeature() {
            return exports.awaitedHandler.runMethod(this, 'hasFeature', []);
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.DOMImplementationPropertyKeys, exports.DOMImplementationConstantKeys);
        }
    };
}
exports.DOMImplementationPropertyKeys = [];
exports.DOMImplementationConstantKeys = [];
//# sourceMappingURL=DOMImplementation.js.map
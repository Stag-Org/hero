"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.XPathExpressionConstantKeys = exports.XPathExpressionPropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
exports.XPathExpressionGenerator = XPathExpressionGenerator;
const AwaitedHandler_1 = __importDefault(require("../AwaitedHandler"));
const inspectInstanceProperties_1 = __importDefault(require("../inspectInstanceProperties"));
const StateMachine_1 = __importDefault(require("../StateMachine"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
exports.awaitedHandler = new AwaitedHandler_1.default('XPathExpression', exports.getState, exports.setState);
function XPathExpressionGenerator() {
    return class XPathExpression {
        constructor() {
        }
        // methods
        evaluate(contextNode, type, result) {
            throw new Error('XPathExpression.evaluate not implemented');
        }
        [Symbol.for('nodejs.util.inspect.custom')]() {
            return (0, inspectInstanceProperties_1.default)(this, exports.XPathExpressionPropertyKeys, exports.XPathExpressionConstantKeys);
        }
    };
}
exports.XPathExpressionPropertyKeys = [];
exports.XPathExpressionConstantKeys = [];
//# sourceMappingURL=XPathExpression.js.map
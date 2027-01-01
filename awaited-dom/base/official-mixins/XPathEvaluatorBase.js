"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.XPathEvaluatorBaseConstantKeys = exports.XPathEvaluatorBasePropertyKeys = exports.awaitedHandler = exports.setState = exports.getState = void 0;
const AwaitedHandler_1 = __importDefault(require("../AwaitedHandler"));
const StateMachine_1 = __importDefault(require("../StateMachine"));
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
exports.awaitedHandler = new AwaitedHandler_1.default('XPathEvaluatorBase', exports.getState, exports.setState);
class XPathEvaluatorBase {
    createExpression(expression, resolver) {
        throw new Error('XPathEvaluatorBase.createExpression not implemented');
    }
    evaluate(expression, contextNode, resolver, type, result) {
        throw new Error('XPathEvaluatorBase.evaluate not implemented');
    }
}
exports.default = XPathEvaluatorBase;
exports.XPathEvaluatorBasePropertyKeys = [];
exports.XPathEvaluatorBaseConstantKeys = [];
//# sourceMappingURL=XPathEvaluatorBase.js.map
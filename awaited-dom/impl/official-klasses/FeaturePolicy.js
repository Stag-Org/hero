"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = __importDefault(require("../../base/StateMachine"));
const FeaturePolicy_1 = require("../../base/official-klasses/FeaturePolicy");
// tslint:disable:variable-name
({ getState: exports.getState, setState: exports.setState } = (0, StateMachine_1.default)());
const FeaturePolicyBaseClass = (0, FeaturePolicy_1.FeaturePolicyGenerator)();
class FeaturePolicy extends FeaturePolicyBaseClass {
}
exports.default = FeaturePolicy;
//# sourceMappingURL=FeaturePolicy.js.map
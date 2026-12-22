"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = exports.getState = void 0;
const StateMachine_1 = require("../../base/StateMachine");
const FeaturePolicy_1 = require("../../base/official-klasses/FeaturePolicy");
// tslint:disable:variable-name
_a = (0, StateMachine_1.default)(), exports.getState = _a.getState, exports.setState = _a.setState;
const FeaturePolicyBaseClass = (0, FeaturePolicy_1.FeaturePolicyGenerator)();
class FeaturePolicy extends FeaturePolicyBaseClass {
}
exports.default = FeaturePolicy;
//# sourceMappingURL=FeaturePolicy.js.map
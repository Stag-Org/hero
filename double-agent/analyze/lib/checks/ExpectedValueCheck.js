"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const BaseCheck_1 = require("@double-agent/analyze/lib/checks/BaseCheck");
class ExpectedValueCheck extends BaseCheck_1.default {
    constructor(identity, meta, expectedValue, value) {
        super(identity, meta);
        this.prefix = 'EVAL';
        this.type = BaseCheck_1.CheckType.Individual;
        this.expectedValue = expectedValue;
        this.value = value;
    }
    get signature() {
        return `${this.id}:${this.expectedValue}`;
    }
    get args() {
        return [this.expectedValue, this.value];
    }
    // The signature holds only the expected value (from the user agent id), so the tested profile always has a check
    // to compare with: its value decides the score.
    generateHumanScore(check) {
        super.generateHumanScore(check);
        if (!check)
            return 0;
        return check.value === this.expectedValue ? 100 : 0;
    }
}
exports.default = ExpectedValueCheck;
//# sourceMappingURL=ExpectedValueCheck.js.map
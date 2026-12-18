"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const BaseCheck_1 = require("@double-agent/analyze/lib/checks/BaseCheck");
class ExpectedValuesCheck extends BaseCheck_1.default {
    constructor(identity, meta, expectedValues, value) {
        super(identity, meta);
        this.prefix = 'EVLS';
        this.type = BaseCheck_1.CheckType.Individual;
        this.expectedValues = expectedValues;
        this.value = value;
    }
    get signature() {
        return `${this.id}:${this.expectedValues.join(',')}`;
    }
    get args() {
        return [this.expectedValues, this.value];
    }
    // The signature holds only the expected values (from the user agent id), so the tested profile always has a check
    // to compare with: its value decides the score.
    generateHumanScore(check) {
        super.generateHumanScore(check);
        if (!check)
            return 0;
        return this.expectedValues.includes(check.value) ? 100 : 0;
    }
}
exports.default = ExpectedValuesCheck;
//# sourceMappingURL=ExpectedValuesCheck.js.map
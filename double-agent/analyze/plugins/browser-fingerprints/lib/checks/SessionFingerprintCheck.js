"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const BaseCheck_1 = require("@double-agent/analyze/lib/checks/BaseCheck");
class SessionFingerprintCheck extends BaseCheck_1.default {
    constructor(identity, meta, fingerprints) {
        super(identity, meta);
        this.prefix = 'SFNG';
        this.type = BaseCheck_1.CheckType.Individual;
        this.fingerprints = fingerprints;
    }
    get signature() {
        return `${this.meta}:${this.constructor.name}`;
    }
    get args() {
        return [this.fingerprints];
    }
    // The fingerprint must stay the same across a session's pages. One sample proves nothing: when the reference
    // browser reported it on several pages, the tested one must too (#236).
    generateHumanScore(check) {
        super.generateHumanScore(check);
        if (!check?.fingerprints.length)
            return 0;
        const samplesNeeded = Math.min(2, this.fingerprints.length);
        if (check.fingerprints.length < samplesNeeded)
            return 0;
        const allMatch = check.fingerprints.every(x => x === check.fingerprints[0]);
        return allMatch ? 100 : 0;
    }
}
exports.default = SessionFingerprintCheck;
//# sourceMappingURL=SessionFingerprintCheck.js.map
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const chromeGate_1 = require("../lib/chromeGate");
function comparison(overrides) {
    return {
        detector: 'creepjs',
        profile: 'windows-11',
        newFailures: [],
        knownFailures: [],
        fixed: [],
        osBound: [],
        failingForBoth: [],
        checks: 10,
        informational: false,
        ...overrides,
    };
}
function run(chrome, comparisons, runErrors = []) {
    return { chromes: [chrome], comparisons, runErrors, missingFiles: [] };
}
describe('Chrome gate', () => {
    it('passes when the new Chrome adds nothing, and counts what it fixes', () => {
        const current = run('158', [
            comparison({
                knownFailures: [
                    { check: 'lie:a', issue: 1 },
                    { check: 'lie:b', issue: 2 },
                ],
            }),
        ]);
        const candidate = run('160', [
            comparison({
                knownFailures: [{ check: 'lie:a', issue: 1 }],
                fixed: [{ check: 'lie:b', issue: 2 }],
            }),
        ]);
        const result = (0, chromeGate_1.compareRuns)(current, candidate);
        expect(result.passed).toBe(true);
        expect(result.lines).toEqual([
            { key: 'creepjs (windows-11)', added: [], gone: ['lie:b'], missing: false },
        ]);
    });
    it('fails on a check only the new Chrome does worse on, whether or not the baseline lists it', () => {
        const current = run('158', [comparison({ newFailures: [] })]);
        const candidate = run('160', [
            comparison({ newFailures: ['trash:x'], knownFailures: [{ check: 'lie:a', issue: 1 }] }),
        ]);
        const result = (0, chromeGate_1.compareRuns)(current, candidate);
        expect(result.passed).toBe(false);
        expect(result.lines[0].added).toEqual(['lie:a', 'trash:x']);
        expect((0, chromeGate_1.gateSummary)(current, candidate, result)).toContain('added: lie:a, trash:x');
    });
    it('ignores information-only detectors and OS-bound checks', () => {
        const current = run('158', [comparison({ detector: 'brotector', informational: true })]);
        const candidate = run('160', [
            comparison({
                detector: 'brotector',
                informational: true,
                newFailures: ['webdriver'],
            }),
        ]);
        expect((0, chromeGate_1.compareRuns)(current, candidate).passed).toBe(true);
        const osBound = (0, chromeGate_1.compareRuns)(run('158', [comparison({})]), run('160', [comparison({ osBound: ['platformMismatch'] })]));
        expect(osBound.passed).toBe(true);
    });
    it('fails when the new Chrome is missing a run or had page errors', () => {
        const current = run('158', [comparison({}), comparison({ profile: 'mac-os-15' })]);
        const missing = (0, chromeGate_1.compareRuns)(current, run('160', [comparison({})]));
        expect(missing.passed).toBe(false);
        expect(missing.lines[1]).toEqual({
            key: 'creepjs (mac-os-15)',
            added: [],
            gone: [],
            missing: true,
        });
        const withErrors = (0, chromeGate_1.compareRuns)(current, run('160', [comparison({}), comparison({ profile: 'mac-os-15' })], ['page timed out']));
        expect(withErrors.passed).toBe(false);
        const noReport = (0, chromeGate_1.compareRuns)(current, {
            ...run('160', [comparison({}), comparison({ profile: 'mac-os-15' })]),
            missingFiles: ['/x/doubleagent-report.json'],
        });
        expect(noReport.passed).toBe(false);
    });
});
//# sourceMappingURL=chromeGate.test.js.map
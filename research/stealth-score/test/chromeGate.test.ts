import { compareRuns, gateSummary, IRun } from '../lib/chromeGate';
import { compare, IComparison } from '../lib/verdict';

function comparison(overrides: Partial<IComparison>): IComparison {
  return {
    detector: 'creepjs',
    profile: 'windows-11',
    newFailures: [],
    knownFailures: [],
    fixed: [],
    osBound: [],
    missing: [],
    failingForBoth: [],
    checks: 10,
    informational: false,
    ...overrides,
  };
}

function run(chrome: string, comparisons: IComparison[], runErrors: string[] = []): IRun {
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
    const result = compareRuns(current, candidate);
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
    const result = compareRuns(current, candidate);
    expect(result.passed).toBe(false);
    expect(result.lines[0].added).toEqual(['lie:a', 'trash:x']);
    expect(gateSummary(current, candidate, result)).toContain('added: lie:a, trash:x');
  });

  it('ignores information-only detectors and OS-bound checks', () => {
    const current = run('158', [
      comparison({}),
      comparison({ detector: 'brotector', informational: true }),
    ]);
    const candidate = run('160', [
      comparison({}),
      comparison({
        detector: 'brotector',
        informational: true,
        newFailures: ['webdriver'],
      }),
    ]);
    expect(compareRuns(current, candidate).passed).toBe(true);

    const osBound = compareRuns(
      run('158', [comparison({})]),
      run('160', [comparison({ osBound: ['platformMismatch'] })]),
    );
    expect(osBound.passed).toBe(true);
  });

  it('fails when the new Chrome is missing a run or had page errors', () => {
    const current = run('158', [comparison({}), comparison({ profile: 'mac-os-15' })]);
    const missing = compareRuns(current, run('160', [comparison({})]));
    expect(missing.passed).toBe(false);
    expect(missing.lines[1]).toEqual({
      key: 'creepjs (mac-os-15)',
      added: [],
      gone: [],
      missing: true,
    });

    const withErrors = compareRuns(
      current,
      run('160', [comparison({}), comparison({ profile: 'mac-os-15' })], ['page timed out']),
    );
    expect(withErrors.passed).toBe(false);

    const noReport = compareRuns(current, {
      ...run('160', [comparison({}), comparison({ profile: 'mac-os-15' })]),
      missingFiles: ['/x/doubleagent-report.json'],
    });
    expect(noReport.passed).toBe(false);
  });

  it('fails when the current default has no results, or lacks a detector the new Chrome has (#237)', () => {
    const empty = compareRuns(run('158', []), run('160', [comparison({})]));
    expect(empty.passed).toBe(false);
    expect(gateSummary(run('158', []), run('160', []), empty)).toContain('nothing to compare');
    expect(gateSummary(run('158', []), run('160', []), empty)).toMatch(/FAILED$/);

    const current = run('158', [comparison({})]);
    const candidate = run('160', [
      comparison({}),
      comparison({ detector: 'doubleagent', newFailures: ['tls:x'] }),
    ]);
    const result = compareRuns(current, candidate);
    expect(result.passed).toBe(false);
    expect(result.lines[1]).toEqual({
      key: 'doubleagent (windows-11)',
      added: ['tls:x'],
      gone: [],
      missing: false,
      missingBefore: true,
    });
    // even when the new Chrome fails nothing there
    const clean = compareRuns(
      current,
      run('160', [comparison({}), comparison({ detector: 'doubleagent' })]),
    );
    expect(clean.passed).toBe(false);
  });
});
test('a required result absent from both reports fails the gate', () => {
  const before = run('old', [comparison({})]);
  const after = run('new', [comparison({})]);
  expect(compareRuns(before, after, ['required (example)']).passed).toBe(false);
  expect(compareRuns({ ...before, runErrors: ['setup'] }, after).passed).toBe(false);
});

test('missing candidate data cannot erase a previously reported failure', () => {
  const result = compareRuns(
    run('1', [comparison({ newFailures: ['x'] })]),
    run('2', [comparison({ missing: ['x'] })]),
  );
  expect(result.passed).toBe(false);
  expect(result.lines[0].gone).toEqual([]);
});

test('a known failure that varies between runs counts neither way', () => {
  const measure = (flagged: boolean) =>
    compare(
      { id: 'creepjs' },
      { id: 'windows-11', matchesHost: false },
      [{ id: 'trash:deviceMemory', status: flagged ? 'warn' : 'pass' }],
      [{ id: 'trash:deviceMemory', status: 'pass' }],
      [{ check: 'creepjs/trash:deviceMemory', issue: 23, mayPass: true }],
    );
  for (const [before, after] of [
    [false, true],
    [true, false],
  ]) {
    const result = compareRuns(run('158', [measure(before)]), run('160', [measure(after)]));
    expect(result.passed).toBe(true);
    expect(result.lines[0]).toMatchObject({ added: [], gone: [] });
  }
});

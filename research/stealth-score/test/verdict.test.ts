import { compare, IBaselineEntry, publicSummary } from '../lib/verdict';
import { ICheckResult } from '../lib/detectors';

const profile = { id: 'windows-11', matchesHost: false };
const creepjs = { id: 'creepjs' };
const pass = (id: string): ICheckResult => ({ id, status: 'pass' });

describe('verdict (#221)', () => {
  it('does not count a check Hero has no result for as fixed', () => {
    const baseline: IBaselineEntry[] = [
      { check: 'creepjs/lie:a', issue: 1 },
      { check: 'creepjs/lie:b', issue: 2 },
    ];
    // lie:a passes now; lie:b is no longer reported at all
    const comparison = compare(
      creepjs,
      profile,
      [pass('lie:a')],
      [pass('lie:a'), pass('lie:b')],
      baseline,
    );
    expect(comparison.fixed).toEqual([{ check: 'lie:a', issue: 1 }]);
    expect(comparison.missing).toEqual(['lie:b']);
    expect(publicSummary([comparison])).toContain('no result for Hero: lie:b');
  });

  it("treats Hero's na as missing, not as a pass, where the control had a result", () => {
    const comparison = compare(
      creepjs,
      profile,
      [
        { id: 'headless', status: 'na' },
        { id: 'webdriver', status: 'na' },
      ],
      [pass('headless'), { id: 'webdriver', status: 'na' }],
      [{ check: 'creepjs/headless', issue: 3 }],
    );
    expect(comparison.missing).toEqual(['headless']);
    expect(comparison.fixed).toEqual([]);
    expect(comparison.newFailures).toEqual([]);
  });

  it('keeps a check DoubleAgent leaves out as passed: it lists only what it flags', () => {
    const comparison = compare(
      { id: 'doubleagent', reportsFailuresOnly: true },
      profile,
      [pass('tls:collected')],
      [pass('tls:collected')],
      [{ check: 'doubleagent/tls:x', issue: 4 }],
    );
    expect(comparison.fixed).toEqual([{ check: 'tls:x', issue: 4 }]);
    expect(comparison.missing).toEqual([]);
  });
});

test('reports a missing non-baseline measurement', () => {
  expect(compare(creepjs, profile, [], [pass('a')], []).missing).toEqual(['a']);
});
test('a missing score is not a verified fix', () => {
  const result = compare(
    { id: 'doubleagent', reportsFailuresOnly: true },
    profile,
    [pass('tls:collected'), { id: 'tls:scored', status: 'fail' }],
    [pass('tls:collected')],
    [{ check: 'doubleagent/tls:x', issue: 1 }],
  );
  expect(result.fixed).toEqual([]);
  expect(result.missing).toContain('tls:x');
});

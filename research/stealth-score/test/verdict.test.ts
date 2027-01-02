import { compare, IBaselineEntry, publicSummary } from '../lib/verdict';
import { detectors, ICheckResult, IDetector } from '../lib/detectors';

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

describe('checks a detector lists only when it flags them', () => {
  const creep = detectors.find(x => x.id === 'creepjs');
  const baseline: IBaselineEntry[] = [{ check: 'creepjs/trash:api', issue: 18 }];
  const clean = { lies: {}, trash: { trashBin: [] } };
  const trashed = { lies: {}, trash: { trashBin: [{ name: 'api', value: 1 }] } };
  const run = (hero: any, control: any, entries: IBaselineEntry[]) =>
    compare(creep, profile, creep.toChecks(hero), creep.toChecks(control), entries);

  it('a known CreepJS trash entry that is gone from a completed run is fixed', () => {
    const comparison = run(clean, clean, baseline);
    expect(comparison.fixed).toEqual([{ check: 'trash:api', issue: 18 }]);
    expect(comparison.missing).toEqual([]);
  });

  it('something CreepJS trashes for the control only is not missing for Hero', () => {
    expect(run(clean, trashed, []).missing).toEqual([]);
  });

  it('the entry is missing when CreepJS did not collect the group', () => {
    const comparison = run({ lies: {} }, clean, baseline);
    expect(comparison.fixed).toEqual([]);
    expect(comparison.missing).toEqual(['trash:api', 'trash:collected']);
  });
});

describe('OS-bound checks', () => {
  const rebrowser = detectors.find(x => x.id === 'rebrowser');
  const run = (type: string, rating: number) =>
    compare(
      rebrowser,
      profile,
      rebrowser.toChecks([{ type, rating, debug: null }]),
      rebrowser.toChecks([{ type, rating: -1, debug: null }]),
      [],
    );

  it('only warns for the color the host decides', () => {
    const comparison = run('platformMismatch', 0.5);
    expect(comparison.osBound).toEqual(['platformMismatch']);
    expect(comparison.newFailures).toEqual([]);
  });

  it('fails for what the host does not decide', () => {
    expect(run('platformMismatch', 1).newFailures).toEqual(['platformMismatch']);
    expect(run('workerConsistency', 1).newFailures).toEqual(['workerConsistency']);
    expect(run('workerConsistency', 0.5).newFailures).toEqual(['workerConsistency']);
  });
});

test('a BotD page that could not start gives no result to compare', () => {
  const botd: IDetector = detectors.find(x => x.id === 'botd');
  expect(() => botd.toChecks({ error: 'TypeError: load is not a function' })).toThrow(
    'load is not a function',
  );
});

test('a probe only Hero fails counts when the control fails another probe of the same check', () => {
  const doubleAgent: Parameters<typeof compare>[0] = {
    id: 'doubleagent',
    reportsFailuresOnly: true,
  };
  const codecs = (...probes: string[]): ICheckResult[] => [
    { id: 'codecs:probably', status: 'fail', probes },
  ];
  const worse = compare(doubleAgent, profile, codecs('a', 'b'), codecs('a'), []);
  expect(worse.newFailures).toEqual(['codecs:probably']);
  expect(worse.failingForBoth).toEqual([]);
  const same = compare(doubleAgent, profile, codecs('a'), codecs('a', 'b'), []);
  expect(same.newFailures).toEqual([]);
  expect(same.failingForBoth).toEqual(['codecs:probably']);
});

test('the summary recommends removing a baseline entry only when no profile needs it', () => {
  const baseline: IBaselineEntry[] = [
    { check: 'creepjs/shared', issue: 1 },
    { check: 'creepjs/done', issue: 2 },
  ];
  const hero = (status: ICheckResult['status']): ICheckResult[] => [
    { id: 'shared', status },
    pass('done'),
  ];
  const control = [pass('shared'), pass('done')];
  const summary = publicSummary([
    compare(creepjs, profile, hero('fail'), control, baseline),
    compare(creepjs, { id: 'mac-os-15', matchesHost: false }, hero('pass'), control, baseline),
  ]);
  const mac = summary.slice(summary.indexOf('creepjs (mac-os-15)'));
  expect(mac).toContain('remove from baseline.json): done (#2)\n');
  expect(mac).toMatch(/now passing for mac-os-15 only .*: shared \(#1\)/);
});

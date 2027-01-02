import { CheckStatus, ICheckResult, IDetector } from './detectors';

export interface IBaselineEntry {
  // detector id and check id, eg "rebrowser/runtimeEnableLeak"
  check: string;
  // the issue that fixes it. Left out for an accepted difference that isn't Hero's to fix (eg the reference
  // profile's machine differs from real users' machines); `why` then says so, and the entry may pass.
  issue?: number;
  // limit the entry to these profile ids; all profiles when left out
  profiles?: string[];
  // the check sometimes passes (a timing window); passing then doesn't fail the job. Needs a root cause in `why`.
  mayPass?: boolean;
  why?: string;
}

export interface IComparison {
  detector: string;
  profile: string;
  // Hero worse than the control, not in the baseline: fails the job
  newFailures: string[];
  // Hero worse than the control, in the baseline: warns
  // (mayPass: its result varies between runs)
  knownFailures: { check: string; issue?: number; mayPass?: boolean }[];
  // in the baseline but Hero no longer worse than the control: fails the job, so the entry gets removed
  fixed: { check: string; issue?: number }[];
  // a check Hero gave no result for (left out, or 'na') where the control had one, and baseline entries for checks
  // Hero gave no result for: not a pass and not a fix, so it fails the job until the detector reports it again
  missing: string[];
  // Hero warns, and the control doesn't, on a check the profile's claimed OS decides (Windows or Mac claimed on Linux)
  osBound: string[];
  // failing for both Hero and the control: what this machine can't pass
  failingForBoth: string[];
  checks: number;
  informational: boolean;
}

const severity: Record<CheckStatus, number> = { na: 0, pass: 0, warn: 1, fail: 2 };

/**
 * A check counts against Hero only when Hero does worse than the control (warn or fail where the control passes,
 * fail where it warns). A check the control never reported counts as passed by it. A check Hero has no result for
 * ('na', or left out) is missing, not passed (#221). When both fail a check that stands for several probes, it counts
 * against Hero if Hero fails a probe the control passes.
 */
export function compare(
  detector: Pick<
    IDetector,
    'id' | 'osBoundChecks' | 'informational' | 'reportsFailuresOnly' | 'failuresOnlyGroups'
  >,
  profile: { id: string; matchesHost: boolean },
  heroChecks: ICheckResult[],
  controlChecks: ICheckResult[],
  baseline: IBaselineEntry[],
): IComparison {
  const control = new Map(controlChecks.map(x => [x.id, x.status]));
  const heroStatus = new Map(heroChecks.map(x => [x.id, x.status]));
  const controlProbes = new Map(controlChecks.map(x => [x.id, x.probes]));
  // whether leaving this check out means it passed
  const isPassWhenLeftOut = (id: string): boolean => {
    if (detector.reportsFailuresOnly) return true;
    const [group] = id.split(':');
    return (
      !!detector.failuresOnlyGroups?.includes(group) &&
      heroStatus.get(`${group}:collected`) === 'pass'
    );
  };
  const hasResult = (id: string, status: CheckStatus | undefined): boolean =>
    status ? status !== 'na' : isPassWhenLeftOut(id);
  const worse: string[] = [];
  const failingForBoth: string[] = [];
  const missing = new Set<string>();
  for (const [id, status] of control) {
    if (status !== 'na' && !heroStatus.has(id) && !isPassWhenLeftOut(id)) missing.add(id);
  }
  for (const check of heroChecks) {
    if (check.status === 'na') {
      if (hasResult(check.id, control.get(check.id))) missing.add(check.id);
      continue;
    }
    const heroSeverity = severity[check.status];
    const controlSeverity = severity[control.get(check.id) ?? 'pass'];
    const sharedProbes = controlProbes.get(check.id);
    const failsOtherProbes =
      heroSeverity > 0 && !!sharedProbes && !!check.probes?.some(x => !sharedProbes.includes(x));
    if (heroSeverity > controlSeverity || failsOtherProbes) worse.push(check.id);
    else if (heroSeverity > 0 && controlSeverity > 0) failingForBoth.push(check.id);
  }

  const osBound = profile.matchesHost
    ? []
    : worse.filter(
        id =>
          heroStatus.get(id) === 'warn' &&
          detector.osBoundChecks?.some(x => id === x || id.startsWith(`${x}.`)),
      );
  const counted = worse.filter(id => !osBound.includes(id));

  const entries = baseline.filter(
    x => x.check.startsWith(`${detector.id}/`) && (!x.profiles || x.profiles.includes(profile.id)),
  );
  const entryFor = (id: string): IBaselineEntry =>
    entries.find(x => x.check === `${detector.id}/${id}`);

  const newFailures = counted.filter(id => !entryFor(id)).sort();
  const knownFailures = counted
    .filter(id => entryFor(id))
    .map(id => {
      const { issue, mayPass } = entryFor(id);
      return { check: id, issue, ...(mayPass ? { mayPass } : {}) };
    })
    .sort((a, b) => a.check.localeCompare(b.check));
  const fixed: IComparison['fixed'] = [];
  for (const entry of entries) {
    if (entry.mayPass || !entry.issue) continue;
    const id = entry.check.slice(detector.id.length + 1);
    if (counted.includes(id)) continue;
    // a check that is gone from Hero's results isn't fixed: the detector no longer reports it (unless the detector
    // lists only what it flags)
    const plugin = id.split(':')[0];
    const unscored =
      detector.id === 'doubleagent' &&
      [heroStatus, control].some(
        results =>
          results.get(plugin + ':collected') !== 'pass' ||
          (results.has(plugin + ':scored') && results.get(plugin + ':scored') !== 'pass'),
      );
    if (unscored || !hasResult(id, heroStatus.get(id))) missing.add(id);
    else fixed.push({ check: id, issue: entry.issue });
  }

  return {
    detector: detector.id,
    profile: profile.id,
    newFailures,
    knownFailures,
    fixed,
    missing: [...missing].sort(),
    osBound: osBound.sort(),
    failingForBoth: failingForBoth.sort(),
    checks: heroChecks.length,
    informational: !!detector.informational,
  };
}

/**
 * One line per detector and profile for the public log: counts, plus the ids of new failures and of fixed baseline
 * entries (those need a change in this repository either way). Known failures are listed by count only.
 */
export function publicSummary(comparisons: IComparison[]): string {
  const lines: string[] = [];
  for (const x of comparisons) {
    const parts = [
      `${x.checks} checks`,
      `${x.newFailures.length} new`,
      `${x.knownFailures.length} known`,
      `${x.fixed.length} fixed`,
      `${x.missing.length} missing`,
      `${x.osBound.length} OS-bound`,
      `${x.failingForBoth.length} failing for both`,
    ];
    let line = `${x.detector} (${x.profile}${x.informational ? ', information only' : ''}): ${parts.join(', ')}`;
    if (x.newFailures.length && !x.informational) line += `\n  new: ${x.newFailures.join(', ')}`;
    if (x.fixed.length && !x.informational) {
      const list = (fixed: IComparison['fixed']): string =>
        fixed.map(f => `${f.check}${f.issue ? ` (#${f.issue})` : ''}`).join(', ');
      // one entry can cover several profiles: removing it would fail those that still need it
      const isNeeded = ({ check }: { check: string }): boolean =>
        comparisons.some(
          other =>
            other !== x &&
            other.detector === x.detector &&
            (other.knownFailures.some(k => k.check === check) || other.missing.includes(check)),
        );
      const removable = x.fixed.filter(f => !isNeeded(f));
      const needed = x.fixed.filter(isNeeded);
      if (removable.length)
        line += `\n  now passing (remove from baseline.json): ${list(removable)}`;
      if (needed.length)
        line += `\n  now passing for ${x.profile} only (take it out of the entry's profiles in baseline.json): ${list(needed)}`;
    }
    if (x.missing.length && !x.informational)
      line += `\n  no result for Hero: ${x.missing.join(', ')}`;
    lines.push(line);
  }
  return lines.join('\n');
}

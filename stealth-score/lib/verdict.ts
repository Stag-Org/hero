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
  knownFailures: { check: string; issue?: number }[];
  // in the baseline but Hero no longer worse than the control: fails the job, so the entry gets removed
  fixed: { check: string; issue?: number }[];
  // Hero worse than the control on a check the profile's claimed OS decides (Windows or Mac claimed on Linux)
  osBound: string[];
  // failing for both Hero and the control: what this machine can't pass
  failingForBoth: string[];
  checks: number;
  informational: boolean;
}

const severity: Record<CheckStatus, number> = { na: 0, pass: 0, warn: 1, fail: 2 };

/**
 * A check counts against Hero only when Hero does worse than the control (warn or fail where the control passes,
 * fail where it warns). A check the control never reported counts as passed by it.
 */
export function compare(
  detector: Pick<IDetector, 'id' | 'osBoundChecks' | 'informational'>,
  profile: { id: string; matchesHost: boolean },
  heroChecks: ICheckResult[],
  controlChecks: ICheckResult[],
  baseline: IBaselineEntry[],
): IComparison {
  const control = new Map(controlChecks.map(x => [x.id, x.status]));
  const worse: string[] = [];
  const failingForBoth: string[] = [];
  for (const check of heroChecks) {
    const heroSeverity = severity[check.status];
    const controlSeverity = severity[control.get(check.id) ?? 'pass'];
    if (heroSeverity > controlSeverity) worse.push(check.id);
    else if (heroSeverity > 0 && controlSeverity > 0) failingForBoth.push(check.id);
  }

  const osBound = profile.matchesHost
    ? []
    : worse.filter(id => detector.osBoundChecks?.some(x => id === x || id.startsWith(`${x}.`)));
  const counted = worse.filter(id => !osBound.includes(id));

  const entries = baseline.filter(
    x => x.check.startsWith(`${detector.id}/`) && (!x.profiles || x.profiles.includes(profile.id)),
  );
  const entryFor = (id: string): IBaselineEntry =>
    entries.find(x => x.check === `${detector.id}/${id}`);

  const newFailures = counted.filter(id => !entryFor(id)).sort();
  const knownFailures = counted
    .filter(id => entryFor(id))
    .map(id => ({ check: id, issue: entryFor(id).issue }))
    .sort((a, b) => a.check.localeCompare(b.check));
  const fixed = entries
    .filter(x => !x.mayPass && x.issue)
    .map(x => x.check.slice(detector.id.length + 1))
    .filter(id => !counted.includes(id))
    .map(id => ({ check: id, issue: entryFor(id).issue }));

  return {
    detector: detector.id,
    profile: profile.id,
    newFailures,
    knownFailures,
    fixed,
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
      `${x.osBound.length} OS-bound`,
      `${x.failingForBoth.length} failing for both`,
    ];
    let line = `${x.detector} (${x.profile}${x.informational ? ', information only' : ''}): ${parts.join(', ')}`;
    if (x.newFailures.length && !x.informational) line += `\n  new: ${x.newFailures.join(', ')}`;
    if (x.fixed.length && !x.informational) {
      line += `\n  now passing (remove from baseline.json): ${x.fixed.map(f => `${f.check}${f.issue ? ` (#${f.issue})` : ''}`).join(', ')}`;
    }
    lines.push(line);
  }
  return lines.join('\n');
}

import * as Fs from 'fs';
import * as Path from 'path';
import { IComparison } from './verdict';

/**
 * The Chrome gate: before a new Chrome becomes Hero's default, the Stealth Score suites run once on the current
 * default and once on the new Chrome (each with its own control), and this compares the two runs. The new Chrome
 * fails the gate when Hero does worse than the control on a check where it didn't with the current default, or
 * when one of its runs is missing or had page errors. A known failure the baseline marks mayPass varies between runs
 * of one Chrome, so it counts neither way.
 *
 * Usage: node stealth-score/lib/chromeGate.js <reports of the current default> <reports of the new Chrome>
 * The output is public (counts and check ids only), like the suites' summaries.
 */

const reportFiles = ['report.json', 'doubleagent-report.json'];

interface IReport {
  chrome: string;
  comparisons: IComparison[];
  runErrors?: string[];
}

export interface IRun {
  chromes: string[];
  comparisons: IComparison[];
  runErrors: string[];
  missingFiles: string[];
}

export interface IGateLine {
  key: string;
  added: string[];
  gone: string[];
  // no result for the new Chrome
  missing: boolean;
  // no result for the current default, so nothing to compare the new Chrome's result with
  missingBefore?: boolean;
}

export interface IGateResult {
  lines: IGateLine[];
  // the current default's reports had no detector results
  emptyCurrent: boolean;
  runErrors: number;
  missingFiles: string[];
  passed: boolean;
}

export function readRun(dir: string): IRun {
  const run: IRun = { chromes: [], comparisons: [], runErrors: [], missingFiles: [] };
  for (const file of reportFiles) {
    const path = Path.join(dir, file);
    if (!Fs.existsSync(path)) {
      run.missingFiles.push(path);
      continue;
    }
    const report = JSON.parse(Fs.readFileSync(path, 'utf8')) as IReport;
    run.chromes.push(report.chrome);
    run.comparisons.push(...report.comparisons);
    run.runErrors.push(...(report.runErrors ?? []));
  }
  return run;
}

// what Hero does worse than the control on in every run, whether or not the baseline knows it
function worseThanControl(comparison: IComparison): Set<string> {
  return new Set([
    ...comparison.newFailures,
    ...comparison.knownFailures.filter(x => !x.mayPass).map(x => x.check),
  ]);
}

const keyOf = (x: IComparison): string => `${x.detector} (${x.profile})`;

export function compareRuns(current: IRun, candidate: IRun, required: string[] = []): IGateResult {
  const lines: IGateLine[] = [];
  const candidateByKey = new Map(candidate.comparisons.map(x => [keyOf(x), x]));
  const currentKeys = new Set(current.comparisons.map(keyOf));
  for (const before of current.comparisons) {
    if (before.informational) continue;
    const key = keyOf(before);
    const after = candidateByKey.get(key);
    if (
      !after ||
      after.informational ||
      after.missing?.length ||
      before.missing?.length ||
      !after.checks ||
      !before.checks
    ) {
      lines.push({ key, added: [], gone: [], missing: true });
      continue;
    }
    const worseBefore = worseThanControl(before);
    const worseAfter = worseThanControl(after);
    lines.push({
      key,
      added: [...worseAfter].filter(x => !worseBefore.has(x)).sort(),
      gone: [...worseBefore].filter(x => !worseAfter.has(x)).sort(),
      missing: false,
    });
  }
  // a detector only the new Chrome's run has: everything it fails on is new
  for (const after of candidate.comparisons) {
    if (after.informational || currentKeys.has(keyOf(after))) continue;
    lines.push({
      key: keyOf(after),
      added: [...worseThanControl(after)].sort(),
      gone: [],
      missing: false,
      missingBefore: true,
    });
  }
  for (const key of required) {
    if (!lines.some(line => line.key === key))
      lines.push({ key, missing: true, missingBefore: true, added: [], gone: [] });
  }
  const emptyCurrent = !current.comparisons.some(x => !x.informational);
  const passed =
    !emptyCurrent &&
    !current.runErrors.length &&
    !current.missingFiles.length &&
    !candidate.missingFiles.length &&
    !candidate.runErrors.length &&
    lines.every(x => !x.missing && !x.missingBefore && !x.added.length);
  return {
    lines,
    emptyCurrent,
    runErrors: candidate.runErrors.length + current.runErrors.length,
    missingFiles: candidate.missingFiles,
    passed,
  };
}

export function gateSummary(current: IRun, candidate: IRun, result: IGateResult): string {
  const out = [
    `Chrome gate: ${candidate.chromes[0] ?? 'new Chrome'} against the current default ${current.chromes[0] ?? ''}`.trim(),
  ];
  for (const line of result.lines) {
    if (line.missing) {
      out.push(`${line.key}: no result for the new Chrome`);
      continue;
    }
    if (line.missingBefore) {
      out.push(
        `${line.key}: no result for the current default (${line.added.length} failing with the new Chrome)`,
      );
      if (line.added.length) out.push(`  failing: ${line.added.join(', ')}`);
      continue;
    }
    out.push(`${line.key}: ${line.added.length} added, ${line.gone.length} gone`);
    if (line.added.length) out.push(`  added: ${line.added.join(', ')}`);
  }
  if (result.emptyCurrent)
    out.push('no detector results for the current default: nothing to compare');
  for (const file of result.missingFiles) out.push(`missing report: ${Path.basename(file)}`);
  if (result.runErrors) out.push(`${result.runErrors} page errors with the new Chrome`);
  out.push(result.passed ? 'PASSED' : 'FAILED');
  return out.join('\n');
}

if (require.main === module) {
  const [currentDir, candidateDir] = process.argv.slice(2);
  if (!currentDir || !candidateDir) {
    console.error('Usage: chromeGate <reports of the current default> <reports of the new Chrome>');
    process.exit(2);
  }
  const current = readRun(Path.resolve(currentDir));
  const candidate = readRun(Path.resolve(candidateDir));
  if (current.missingFiles.length) {
    console.error(`No reports for the current default: ${current.missingFiles.join(', ')}`);
    process.exit(2);
  }
  const required = ['rebrowser', 'creepjs', 'botd', 'doubleagent'].flatMap(name =>
    ['windows-11', 'mac-os-15'].map(profile => name + ' (' + profile + ')'),
  );
  const result = compareRuns(current, candidate, required);
  // biome-ignore lint/suspicious/noConsole: prints to the console on purpose
  console.log(gateSummary(current, candidate, result));
  process.exitCode = result.passed ? 0 : 1;
}

/**
 * Runs four open bot detectors against Hero and against the same Chrome launched plainly (the control), and fails
 * only when Hero does worse than the control on a check that baseline.json doesn't list.
 *
 * Opt-in: set HERO_STEALTH_SCORE=1. The "Stealth Score" workflow runs it inside a network namespace that has only
 * a loopback interface, so nothing here can reach the internet. Every page is served by this test on 127.0.0.1 and
 * localhost. See stealth-score/README.md.
 *
 * Output:
 * - the public summary (counts, ids of new failures and of fixed baseline entries) is printed and written to
 *   summary.txt in the reports folder;
 * - the full report (every check with its details, for Hero and the control) is written to report.json in the
 *   reports folder, which is gitignored and never uploaded.
 */
import * as Fs from 'fs';
import * as Path from 'path';
import { Helpers, Hero } from '@stag-org/hero-testing';
import { defaultBrowserEngine } from '@stag-org/default-browser-emulator';
import BrowserEngine from '@stag-org/default-browser-emulator/lib/BrowserEngine';
import {
  chromePackageScope,
  resolveChromePackage,
} from '@stag-org/default-browser-emulator/lib/chromePackages';
import ControlBrowser from '../lib/ControlBrowser';
import DetectorServer from '../lib/DetectorServer';
import { detectors, ICheckResult, IDetector } from '../lib/detectors';
import { compare, IBaselineEntry, IComparison, publicSummary } from '../lib/verdict';
import reportsDir from '../lib/reportsDir';

const runSuite = process.env.HERO_STEALTH_SCORE === '1';
const describeSuite = runSuite ? describe : describe.skip;

const baseline: IBaselineEntry[] = JSON.parse(
  Fs.readFileSync(Path.join(__dirname, '..', 'baseline.json'), 'utf8'),
).knownFailures;

// One profile per operating system the default Chrome has emulator data for. The selector names the default
// Chrome's version: with several Chrome packages installed (the Chrome gate), Hero would pick any of them.
const chrome = `chrome = ${defaultBrowserEngine.majorVersion}`;
const profiles = [
  { id: 'windows-11', userAgent: `~ windows = 11 & ${chrome}`, os: 'win32' },
  { id: 'mac-os-15', userAgent: `~ mac = 15 & ${chrome}`, os: 'darwin' },
];

interface IRunRecord {
  detector: string;
  browser: 'control' | 'hero';
  profile?: string;
  identity?: unknown;
  timedOut?: boolean;
  error?: string;
  checks: ICheckResult[];
}

const records: IRunRecord[] = [];
const comparisons: IComparison[] = [];
let engine: BrowserEngine;
let runCounter = 0;

function newRunId(label: string): string {
  runCounter += 1;
  return `${label}-${runCounter}-${Date.now().toString(36)}`;
}

/**
 * What chromiumdash.appspot.com would answer for the latest stable Chrome: the highest version the Chrome package
 * pins for any operating system (Windows and Mac builds can be a patch ahead of Linux).
 */
function latestStableChrome(): string {
  const versions = [engine.fullVersion];
  try {
    // from the emulator, which declares the default Chrome: research/ does not (#59)
    // eslint-disable-next-line global-require,import/no-dynamic-require
    const pkg = require(
      resolveChromePackage(`${chromePackageScope}/${defaultBrowserEngine.id}/package.json`),
    );
    versions.push(pkg.fullVersion, ...Object.values<string>(pkg.fullVersionOverridesByOs ?? {}));
  } catch {
    // not installed: the engine's own version is all there is
  }
  const parts = (version: string): number[] => version.split('.').map(Number);
  return versions.filter(Boolean).sort((a, b) => {
    const [x, y] = [parts(a), parts(b)];
    for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
      if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
    }
    return 0;
  })[0];
}

function toChecks(detector: IDetector, posted: any): ICheckResult[] {
  if (posted.error)
    throw new Error(`${detector.id}: the page could not collect results: ${posted.error}`);
  return detector.toChecks(posted.results);
}

describeSuite('Stealth Score', () => {
  beforeAll(() => {
    engine = new BrowserEngine(defaultBrowserEngine);
  });

  afterAll(async () => {
    await Helpers.afterAll();
    if (!records.length) return;
    const dir = reportsDir();
    Fs.mkdirSync(dir, { recursive: true });
    const summary = [
      `Stealth Score: Chrome ${engine.fullVersion}, ${comparisons.length} detector runs`,
      publicSummary(comparisons),
    ].join('\n');
    Fs.writeFileSync(Path.join(dir, 'summary.txt'), `${summary}\n`);
    Fs.writeFileSync(
      Path.join(dir, 'report.json'),
      JSON.stringify(
        { chrome: engine.fullVersion, createdAt: new Date().toISOString(), comparisons, records },
        null,
        2,
      ),
    );
    // eslint-disable-next-line no-console
    console.log(`${summary}\n\nFull report: ${Path.join(dir, 'report.json')} (local only)`);
  });

  for (const detector of detectors) {
    describe(`${detector.name}`, () => {
      let server: DetectorServer;
      let controlChecks: ICheckResult[];

      beforeAll(async () => {
        server = new DetectorServer(detector, { chromeStableVersion: latestStableChrome() });
        await server.start();

        const control = new ControlBrowser(engine.executablePath);
        const runId = newRunId(`${detector.id}-control`);
        try {
          await control.open(server.entryUrl(runId));
          const posted = await server.waitForResult(runId, detector.collector.giveUpAfterMs + 20e3);
          controlChecks = toChecks(detector, posted);
          records.push({
            detector: detector.id,
            browser: 'control',
            identity: { mode: control.mode },
            timedOut: posted.timedOut,
            checks: controlChecks,
          });
        } finally {
          await control.close();
        }
      }, 120e3);

      afterAll(async () => {
        await server?.close();
      });

      for (const profile of profiles) {
        it(`Hero as ${profile.id} does no worse than the control`, async () => {
          expect(controlChecks).toBeTruthy();

          const hero = new Hero({ userAgent: profile.userAgent });
          Helpers.needsClosing.push(hero);
          const runId = newRunId(`${detector.id}-${profile.id}`);
          await hero.goto(server.entryUrl(runId), { timeoutMs: 30e3 });
          await hero.waitForLoad('DomContentLoaded');
          await detector.driveHero?.(hero);
          const posted = await server.waitForResult(runId, detector.collector.giveUpAfterMs + 20e3);
          const meta = await hero.meta;
          await hero.close();

          const heroChecks = toChecks(detector, posted);
          records.push({
            detector: detector.id,
            browser: 'hero',
            profile: profile.id,
            identity: { userAgent: meta.userAgentString, viewport: meta.viewport },
            timedOut: posted.timedOut,
            checks: heroChecks,
          });

          const comparison = compare(
            detector,
            { id: profile.id, matchesHost: profile.os === process.platform },
            heroChecks,
            controlChecks,
            baseline,
          );
          comparisons.push(comparison);

          if (detector.informational) return;
          // new failures: fix them, or add them to baseline.json with the issue that will fix them.
          // fixed: remove their entries from baseline.json.
          // missing: the detector gave no result for Hero where it had one for the control, or no longer reports a
          // baseline entry's check
          expect({
            newFailures: comparison.newFailures,
            fixed: comparison.fixed,
            missing: comparison.missing,
          }).toEqual({ newFailures: [], fixed: [], missing: [] });
        }, 120e3);
      }
    });
  }
});

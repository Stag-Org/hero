/**
 * Scores Hero with DoubleAgent (this repository's own detector) against real Chrome of the same version, as
 * collected from real machines (Stag-Org/browser-profile-data). The control (the same Chrome binary started
 * plainly on this machine) is scored too, so a difference counts against Hero only when the control doesn't
 * have it: what any browser on a Linux runner shows (codecs, TLS cipher order, its own user agent) isn't
 * Hero's.
 *
 * Opt-in: set HERO_STEALTH_SCORE=1. Needs (see stealth-score/README.md):
 * - DoubleAgent's four host names resolving to 127.0.0.1, and openssl to create its certificate;
 * - a clone of Stag-Org/browser-profile-data next to this repository, or DA_PROFILES_DATA_DIR.
 *
 * Output: the public summary (counts and ids of new failures) is printed and written to doubleagent-summary.txt
 * in the reports folder; the full report (every flagged probe with expected and actual values) goes to
 * doubleagent-report.json there. The folder is gitignored and never uploaded.
 */
import '../lib/doubleAgentEnv';
import * as Fs from 'fs';
import { randomUUID } from 'crypto';
import * as Os from 'os';
import * as Path from 'path';
import CollectServer from '@double-agent/collect-controller/lib/Server';
import { Helpers, Hero } from '@stag-org/hero-testing';
import { defaultBrowserEngine } from '@stag-org/default-browser-emulator';
import BrowserEngine from '@stag-org/default-browser-emulator/lib/BrowserEngine';
import {
  analyzeAssignment,
  certificateSpkiFlag,
  checkHostsAndCertificates,
  generateProbes,
  IDoubleAgentResult,
  probesDataDir,
  runAssignments,
  skippedPluginIds,
  startCollect,
  userAgentIdFor,
  writeUserAgentsToTest,
} from '../lib/doubleAgent';
import { ControlRunnerFactory, HeroRunnerFactory } from '../lib/doubleAgentRunners';
import { compare, IBaselineEntry, IComparison, publicSummary } from '../lib/verdict';
import reportsDir from '../lib/reportsDir';

const runSuite = process.env.HERO_STEALTH_SCORE === '1';
const describeSuite = runSuite ? describe : describe.skip;

const baseline: IBaselineEntry[] = JSON.parse(
  Fs.readFileSync(Path.join(__dirname, '..', 'baseline.json'), 'utf8'),
).knownFailures;

// the same profiles as detectors.test.ts
const profiles = [
  { id: 'windows-11', os: 'win32' },
  { id: 'mac-os-15', os: 'darwin' },
];

const pluginIds = [
  'browser-codecs',
  'browser-dom-environment',
  'browser-fingerprints',
  'browser-fonts',
  'browser-speech',
  'browser-webrtc',
  'http-assets',
  'http-basic-cookies',
  'http-basic-headers',
  'http-ua-hints',
  'http-websockets',
  'http-xhr',
  'http2-session',
  'tls-clienthello',
];

// DoubleAgent lists only the checks it flags
const detector = { id: 'doubleagent', informational: false, reportsFailuresOnly: true };

describeSuite('DoubleAgent', () => {
  const workDir = Path.join(Os.tmpdir(), 'hero-work-' + randomUUID());
  let engine: BrowserEngine;
  let userAgentIds: string[];
  const results: {
    hero: Record<string, IDoubleAgentResult>;
    control: Record<string, IDoubleAgentResult>;
  } = {
    hero: {},
    control: {},
  };
  const runErrors: string[] = [];
  const comparisons: IComparison[] = [];
  let collectServer: CollectServer;
  const consoleLog = console.log;

  // runs both browsers through every page: about 10 minutes on a GitHub runner since the worker, iframe and WebRTC
  // pages (#147, #148), so the hook gets 20
  beforeAll(async () => {
    // DoubleAgent logs every request and probe; keep errors only
    console.log = () => null;
    engine = new BrowserEngine(defaultBrowserEngine);
    userAgentIds = profiles.map(x => userAgentIdFor(x.id, defaultBrowserEngine.id));
    await checkHostsAndCertificates();
    await generateProbes(defaultBrowserEngine.id, workDir, userAgentIds);
    collectServer = await startCollect();

    const userAgentsToTestPath = Path.join(workDir, 'userAgentsToTest.json');
    await writeUserAgentsToTest(defaultBrowserEngine.id, userAgentIds, userAgentsToTestPath);

    const heroFactory = new HeroRunnerFactory(userAgent => {
      const hero = new Hero({ userAgent });
      Helpers.needsClosing.push(hero);
      return hero;
    }, skippedPluginIds);
    await runAssignments(heroFactory, userAgentsToTestPath, Path.join(workDir, 'hero'), 5).catch(
      error => {
        runErrors.push('hero assignment failed: ' + String(error));
      },
    );

    const controlFactory = new ControlRunnerFactory(
      engine.executablePath,
      [certificateSpkiFlag()],
      skippedPluginIds,
    );
    await runAssignments(
      controlFactory,
      userAgentsToTestPath,
      Path.join(workDir, 'control'),
      1,
    ).catch(error => {
      runErrors.push('control assignment failed: ' + String(error));
    });
    runErrors.push(...heroFactory.errors, ...controlFactory.errors);

    const expectedPluginIds = pluginIds.filter(x => !skippedPluginIds.includes(x));
    for (const userAgentId of userAgentIds) {
      for (const browser of ['hero', 'control'] as const) {
        try {
          const result = analyzeAssignment(
            Path.join(workDir, browser),
            userAgentId,
            expectedPluginIds,
          );
          results[browser][userAgentId] = result;
          for (const check of result.checks) {
            if (check.status === 'fail' && /:(collected|scored)$/.test(check.id))
              runErrors.push([browser, userAgentId, check.id].join(' '));
          }
          if (!result.probes) runErrors.push(browser + ' ' + userAgentId + ' no probes');
        } catch (error) {
          runErrors.push(browser + ' ' + userAgentId + ' ' + String(error));
        }
      }
    }
  }, 1200e3);

  afterAll(async () => {
    console.log = consoleLog;
    await collectServer?.close();
    await Helpers.afterAll();
    if (Object.keys(results.hero).length) {
      const dir = reportsDir();
      Fs.mkdirSync(dir, { recursive: true });
      const summary = [
        `DoubleAgent: Chrome ${engine.fullVersion} scored against real Chrome ${defaultBrowserEngine.id} profiles`,
        publicSummary(comparisons),
        runErrors.length ? `${runErrors.length} page errors (see the full report)` : '',
      ]
        .filter(Boolean)
        .join('\n');
      Fs.writeFileSync(Path.join(dir, 'doubleagent-summary.txt'), `${summary}\n`);
      Fs.writeFileSync(
        Path.join(dir, 'doubleagent-report.json'),
        JSON.stringify(
          {
            chrome: engine.fullVersion,
            createdAt: new Date().toISOString(),
            runErrors,
            comparisons,
            results,
          },
          null,
          2,
        ),
      );
      console.log(
        `${summary}\n\nFull report: ${Path.join(dir, 'doubleagent-report.json')} (local only)`,
      );
    }
    await Fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => null);
    await Fs.promises.rm(probesDataDir, { recursive: true, force: true }).catch(() => null);
  }, 60e3);

  it('loads every page in Hero and in the control', () => {
    // page errors are listed in the full report; the first ones show here
    expect(runErrors.slice(0, 5)).toEqual([]);
  });

  for (const profile of profiles) {
    it(`Hero as ${profile.id} does no worse than the control`, () => {
      const userAgentId = userAgentIdFor(profile.id, defaultBrowserEngine.id);
      const hero = results.hero[userAgentId];
      const control = results.control[userAgentId];
      expect(hero).toBeTruthy();
      expect(control).toBeTruthy();

      const comparison = compare(
        detector,
        { id: profile.id, matchesHost: profile.os === process.platform },
        hero.checks,
        control.checks,
        baseline,
      );
      comparison.checks = hero.probes;
      comparisons.push(comparison);

      // new failures: fix them, or add them to baseline.json with the issue that will fix them.
      // fixed: remove their entries from baseline.json.
      expect({ newFailures: comparison.newFailures, fixed: comparison.fixed }).toEqual({
        newFailures: [],
        fixed: [],
      });
    });
  }
});

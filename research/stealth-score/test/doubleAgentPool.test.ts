/**
 * Runs a pool of Hero sessions through DoubleAgent's over-time pages, as a scraper runs them, and reports what a
 * detector sees across sessions: repeated fingerprints, TLS or HTTP/2 fingerprints that change for one claimed
 * browser, and how fast pages are requested. Opt-in like doubleAgent.test.ts (HERO_STEALTH_SCORE=1);
 * HERO_STEALTH_POOL_SIZE sets the number of sessions (20). The summary goes to doubleagent-pool-summary.txt in
 * the reports folder, the full report to doubleagent-pool-report.json (local only).
 */
import '../lib/doubleAgentEnv';
import * as Fs from 'fs';
import { randomUUID } from 'crypto';
import * as Os from 'os';
import * as Path from 'path';
import { Helpers, Hero } from '@stag-org/hero-testing';
import { defaultBrowserEngine } from '@stag-org/default-browser-emulator';
import BrowserEngine from '@stag-org/default-browser-emulator/lib/BrowserEngine';
import CollectServer from '@double-agent/collect-controller/lib/Server';
import Config from '@double-agent/config';
import {
  checkHostsAndCertificates,
  generateProbes,
  probesDataDir,
  runAssignments,
  startCollect,
  userAgentIdFor,
  writeUserAgentsToTest,
} from '../lib/doubleAgent';
import { HeroRunnerFactory } from '../lib/doubleAgentRunners';
import { analyzePool, IPoolReport } from '../lib/doubleAgentPool';
import reportsDir from '../lib/reportsDir';

const runSuite = process.env.HERO_STEALTH_SCORE === '1';
const describeSuite = runSuite ? describe : describe.skip;

// a pool of Hero sessions, each its own Hero (as a scraper runs them), all claiming the same device type
const poolSize = Number(process.env.HERO_STEALTH_POOL_SIZE) || 20;
const profileId = 'windows-11';
// the plugins with over-time pages
const poolPluginIds = ['browser-fingerprints', 'tls-clienthello', 'http2-session'];

describeSuite('DoubleAgent pool', () => {
  const workDir = Path.join(Os.tmpdir(), 'hero-work-' + randomUUID());
  let report: IPoolReport;
  let runErrors: string[] = [];
  let collectServer: CollectServer;
  const consoleLog = console.log;

  beforeAll(async () => {
    console.log = () => null;
    const engine = new BrowserEngine(defaultBrowserEngine);
    const userAgentId = userAgentIdFor(profileId, defaultBrowserEngine.id);
    await checkHostsAndCertificates();
    await generateProbes(defaultBrowserEngine.id, workDir, [userAgentId]);
    Config.collect.overTimeSessionCount = poolSize;
    collectServer = await startCollect();

    const userAgentsToTestPath = Path.join(workDir, 'userAgentsToTest.json');
    await writeUserAgentsToTest(defaultBrowserEngine.id, [userAgentId], userAgentsToTestPath, {
      overTime: true,
    });

    // only the pool's plugins load their pages
    const pluginsDir = Path.resolve(
      Path.dirname(require.resolve('@double-agent/collect-tls-clienthello/package.json')),
      '..',
    );
    const skipped = Fs.readdirSync(pluginsDir).filter(x => !poolPluginIds.includes(x));
    const heroFactory = new HeroRunnerFactory(userAgent => {
      const hero = new Hero({ userAgent });
      Helpers.needsClosing.push(hero);
      return hero;
    }, skipped);
    const dataDir = Path.join(workDir, 'hero');
    await runAssignments(
      heroFactory,
      userAgentsToTestPath,
      dataDir,
      Math.min(5, poolSize),
      'OverTime',
    );
    runErrors = heroFactory.errors;
    report = analyzePool(dataDir);
    report.chrome = engine.fullVersion;
  }, 900e3);

  afterAll(async () => {
    console.log = consoleLog;
    await collectServer?.close();
    await Helpers.afterAll();
    if (report) {
      const dir = reportsDir();
      Fs.mkdirSync(dir, { recursive: true });
      const { fingerprints, tls, http2, pacing } = report;
      const summary = [
        `DoubleAgent pool: ${report.sessions} Hero sessions as ${profileId}, Chrome ${report.chrome}`,
        `Fingerprints: ${fingerprints.distinct} distinct of ${fingerprints.collected}; the most common is ` +
          `${Math.round(fingerprints.largestShare * 100)}% of collected observations; DoubleAgent over-time score ${fingerprints.doubleAgentScore ?? 'unavailable'}`,
        `TLS: ${tls.distinctJa4} JA4 across ${tls.collected} sessions. HTTP/2: ${http2.distinctAkamai} Akamai fingerprints across ${http2.collected}`,
        pacing.recordedSessions !== report.sessions || !pacing.recordedSessions
          ? `Pacing unavailable. Request logs cover ${pacing.recordedSessions} of ${report.sessions} sessions.`
          : `Pacing: ${pacing.pagesPerMinute} pages a minute over ${pacing.minutes} min; shortest gap between pages ${pacing.shortestPageGapMs} ms`,
      ].join('\n');
      Fs.writeFileSync(Path.join(dir, 'doubleagent-pool-summary.txt'), `${summary}\n`);
      Fs.writeFileSync(
        Path.join(dir, 'doubleagent-pool-report.json'),
        JSON.stringify({ createdAt: new Date().toISOString(), runErrors, report }, null, 2),
      );
      console.log(summary);
    }
    await Fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => null);
    await Fs.promises.rm(probesDataDir, { recursive: true, force: true }).catch(() => null);
  }, 60e3);

  it('runs every session', () => {
    expect(runErrors.slice(0, 5)).toEqual([]);
    expect(report.sessions).toBe(poolSize);
    expect(report.pacing.recordedSessions).toBe(poolSize);
    expect(report.fingerprints.collected).toBe(poolSize);
    expect(report.tls.collected).toBe(poolSize);
    expect(report.http2.collected).toBe(poolSize);
  });

  it('keeps one TLS and one HTTP/2 fingerprint for the claimed browser', () => {
    expect(report.tls.distinctJa4).toBe(1);
    expect(report.http2.distinctAkamai).toBe(1);
  });
});

test('a pool without sessions has no score', () => {
  const report = analyzePool(Path.join(Os.tmpdir(), 'hero-no-pool-' + randomUUID()));
  expect(report.sessions).toBe(0);
  expect(report.fingerprints.doubleAgentScore).toBeNull();
});

test("the WebRTC page uses DoubleAgent's own STUN server", () => {
  expect(Config.collect.stunPort).toBeGreaterThan(0);
});

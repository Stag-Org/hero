"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * Runs a pool of Hero sessions through DoubleAgent's over-time pages, as a scraper runs them, and reports what a
 * detector sees across sessions: repeated fingerprints, TLS or HTTP/2 fingerprints that change for one claimed
 * browser, and how fast pages are requested. Opt-in like doubleAgent.test.ts (HERO_STEALTH_SCORE=1);
 * HERO_STEALTH_POOL_SIZE sets the number of sessions (20). The summary goes to doubleagent-pool-summary.txt in
 * the reports folder, the full report to doubleagent-pool-report.json (local only).
 */
require("../lib/doubleAgentEnv");
// eslint-disable-next-line import/order
const Fs = require("fs");
const Os = require("os");
const Path = require("path");
const hero_testing_1 = require("@stag-org/hero-testing");
const default_browser_emulator_1 = require("@stag-org/default-browser-emulator");
const BrowserEngine_1 = require("@stag-org/default-browser-emulator/lib/BrowserEngine");
const config_1 = require("@double-agent/config");
const doubleAgent_1 = require("../lib/doubleAgent");
const doubleAgentRunners_1 = require("../lib/doubleAgentRunners");
const doubleAgentPool_1 = require("../lib/doubleAgentPool");
const reportsDir_1 = require("../lib/reportsDir");
const runSuite = process.env.HERO_STEALTH_SCORE === '1';
const describeSuite = runSuite ? describe : describe.skip;
// a pool of Hero sessions, each its own Hero (as a scraper runs them), all claiming the same device type
const poolSize = Number(process.env.HERO_STEALTH_POOL_SIZE) || 20;
const profileId = 'windows-11';
// the plugins with over-time pages
const poolPluginIds = ['browser-fingerprints', 'tls-clienthello', 'http2-session'];
describeSuite('DoubleAgent pool', () => {
    const workDir = Path.join(Os.tmpdir(), `hero-stealth-score-pool-${process.pid}`);
    let report;
    let runErrors = [];
    let collectServer;
    const consoleLog = console.log;
    beforeAll(async () => {
        console.log = () => null;
        const engine = new BrowserEngine_1.default(default_browser_emulator_1.defaultBrowserEngine);
        const userAgentId = (0, doubleAgent_1.userAgentIdFor)(profileId, default_browser_emulator_1.defaultBrowserEngine.id);
        await (0, doubleAgent_1.checkHostsAndCertificates)();
        await (0, doubleAgent_1.generateProbes)(default_browser_emulator_1.defaultBrowserEngine.id, workDir, [userAgentId]);
        config_1.default.collect.overTimeSessionCount = poolSize;
        collectServer = await (0, doubleAgent_1.startCollect)();
        const userAgentsToTestPath = Path.join(workDir, 'userAgentsToTest.json');
        await (0, doubleAgent_1.writeUserAgentsToTest)(default_browser_emulator_1.defaultBrowserEngine.id, [userAgentId], userAgentsToTestPath, {
            overTime: true,
        });
        // only the pool's plugins load their pages
        const pluginsDir = Path.resolve(Path.dirname(require.resolve('@double-agent/collect-tls-clienthello/package.json')), '..');
        const skipped = Fs.readdirSync(pluginsDir).filter(x => !poolPluginIds.includes(x));
        const heroFactory = new doubleAgentRunners_1.HeroRunnerFactory(userAgent => {
            const hero = new hero_testing_1.Hero({ userAgent });
            hero_testing_1.Helpers.needsClosing.push(hero);
            return hero;
        }, skipped);
        const dataDir = Path.join(workDir, 'hero');
        await (0, doubleAgent_1.runAssignments)(heroFactory, userAgentsToTestPath, dataDir, 5);
        runErrors = heroFactory.errors;
        report = (0, doubleAgentPool_1.analyzePool)(dataDir);
        report.chrome = engine.fullVersion;
    }, 900e3);
    afterAll(async () => {
        console.log = consoleLog;
        await collectServer?.close();
        await hero_testing_1.Helpers.afterAll();
        if (report) {
            const dir = (0, reportsDir_1.default)();
            Fs.mkdirSync(dir, { recursive: true });
            const { fingerprints, tls, http2, pacing } = report;
            const summary = [
                `DoubleAgent pool: ${report.sessions} Hero sessions as ${profileId}, Chrome ${report.chrome}`,
                `Fingerprints: ${fingerprints.distinct} distinct of ${fingerprints.collected}; the most common is ` +
                    `${Math.round(fingerprints.largestShare * 100)}% of sessions; DoubleAgent over-time score ${fingerprints.doubleAgentScore}`,
                `TLS: ${tls.distinctJa4} JA4 across ${tls.collected} sessions. HTTP/2: ${http2.distinctAkamai} Akamai fingerprints across ${http2.collected}`,
                `Pacing: ${pacing.pagesPerMinute} pages a minute over ${pacing.minutes} min; shortest gap between pages ${pacing.shortestPageGapMs} ms`,
            ].join('\n');
            Fs.writeFileSync(Path.join(dir, 'doubleagent-pool-summary.txt'), `${summary}\n`);
            Fs.writeFileSync(Path.join(dir, 'doubleagent-pool-report.json'), JSON.stringify({ createdAt: new Date().toISOString(), runErrors, report }, null, 2));
            // eslint-disable-next-line no-console
            console.log(summary);
        }
        await Fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => null);
        await Fs.promises.rm(doubleAgent_1.probesDataDir, { recursive: true, force: true }).catch(() => null);
    }, 60e3);
    it('runs every session', () => {
        expect(runErrors.slice(0, 5)).toEqual([]);
        expect(report.sessions).toBe(poolSize);
        expect(report.fingerprints.collected).toBe(poolSize);
        expect(report.tls.collected).toBe(poolSize);
        expect(report.http2.collected).toBe(poolSize);
    });
    it('keeps one TLS and one HTTP/2 fingerprint for the claimed browser', () => {
        expect(report.tls.distinctJa4).toBe(1);
        expect(report.http2.distinctAkamai).toBe(1);
    });
});
//# sourceMappingURL=doubleAgentPool.test.js.map
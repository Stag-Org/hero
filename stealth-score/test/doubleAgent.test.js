"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * Scores Hero with DoubleAgent (this repository's own detector) against real Chrome of the same version, as
 * collected from real machines (Stag-Org/browser-profile-data). The control (the same Chrome binary started
 * plainly on this machine) is scored too, so a difference counts against Hero only when the control doesn't
 * have it: what any browser on a Linux runner shows (codecs, TLS cipher order, its own user agent) isn't
 * Hero's.
 *
 * Opt-in: set HERO_STEALTH_SCORE=1. Needs (see stealth-score/README.md):
 * - DoubleAgent's four host names resolving to 127.0.0.1, and its certificate (double-agent/collect/certs);
 * - a clone of Stag-Org/browser-profile-data next to this repository, or DA_PROFILES_DATA_DIR.
 *
 * Output: the public summary (counts and ids of new failures) is printed and written to doubleagent-summary.txt
 * in the reports folder; the full report (every flagged probe with expected and actual values) goes to
 * doubleagent-report.json there. The folder is gitignored and never uploaded.
 */
require("../lib/doubleAgentEnv");
// eslint-disable-next-line import/order
const Fs = require("fs");
const Os = require("os");
const Path = require("path");
const hero_testing_1 = require("@stag-org/hero-testing");
const default_browser_emulator_1 = require("@stag-org/default-browser-emulator");
const BrowserEngine_1 = require("@stag-org/default-browser-emulator/lib/BrowserEngine");
const doubleAgent_1 = require("../lib/doubleAgent");
const doubleAgentRunners_1 = require("../lib/doubleAgentRunners");
const verdict_1 = require("../lib/verdict");
const reportsDir_1 = require("../lib/reportsDir");
const runSuite = process.env.HERO_STEALTH_SCORE === '1';
const describeSuite = runSuite ? describe : describe.skip;
const baseline = JSON.parse(Fs.readFileSync(Path.join(__dirname, '..', 'baseline.json'), 'utf8')).knownFailures;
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
const detector = { id: 'doubleagent', informational: false };
describeSuite('DoubleAgent', () => {
    const workDir = Path.join(Os.tmpdir(), `hero-stealth-score-doubleagent-${process.pid}`);
    let engine;
    let userAgentIds;
    const results = {
        hero: {},
        control: {},
    };
    const runErrors = [];
    const comparisons = [];
    let collectServer;
    const consoleLog = console.log;
    // runs both browsers through every page: about 10 minutes on a GitHub runner since the worker, iframe and WebRTC
    // pages (#147, #148), so the hook gets 20
    beforeAll(async () => {
        // DoubleAgent logs every request and probe; keep errors only
        console.log = () => null;
        engine = new BrowserEngine_1.default(default_browser_emulator_1.defaultBrowserEngine);
        userAgentIds = profiles.map(x => (0, doubleAgent_1.userAgentIdFor)(x.id, default_browser_emulator_1.defaultBrowserEngine.id));
        await (0, doubleAgent_1.checkHostsAndCertificates)();
        await (0, doubleAgent_1.generateProbes)(default_browser_emulator_1.defaultBrowserEngine.id, workDir, userAgentIds);
        collectServer = await (0, doubleAgent_1.startCollect)();
        const userAgentsToTestPath = Path.join(workDir, 'userAgentsToTest.json');
        await (0, doubleAgent_1.writeUserAgentsToTest)(default_browser_emulator_1.defaultBrowserEngine.id, userAgentIds, userAgentsToTestPath);
        const heroFactory = new doubleAgentRunners_1.HeroRunnerFactory(userAgent => {
            const hero = new hero_testing_1.Hero({ userAgent });
            hero_testing_1.Helpers.needsClosing.push(hero);
            return hero;
        }, doubleAgent_1.skippedPluginIds);
        await (0, doubleAgent_1.runAssignments)(heroFactory, userAgentsToTestPath, Path.join(workDir, 'hero'), 5);
        const controlFactory = new doubleAgentRunners_1.ControlRunnerFactory(engine.executablePath, [(0, doubleAgent_1.certificateSpkiFlag)()], doubleAgent_1.skippedPluginIds);
        await (0, doubleAgent_1.runAssignments)(controlFactory, userAgentsToTestPath, Path.join(workDir, 'control'), 1);
        runErrors.push(...heroFactory.errors, ...controlFactory.errors);
        const expectedPluginIds = pluginIds.filter(x => !doubleAgent_1.skippedPluginIds.includes(x));
        for (const userAgentId of userAgentIds) {
            for (const browser of ['hero', 'control']) {
                results[browser][userAgentId] = (0, doubleAgent_1.analyzeAssignment)(Path.join(workDir, browser), userAgentId, expectedPluginIds);
            }
        }
    }, 1200e3);
    afterAll(async () => {
        console.log = consoleLog;
        await collectServer?.close();
        await hero_testing_1.Helpers.afterAll();
        if (Object.keys(results.hero).length) {
            const dir = (0, reportsDir_1.default)();
            Fs.mkdirSync(dir, { recursive: true });
            const summary = [
                `DoubleAgent: Chrome ${engine.fullVersion} scored against real Chrome ${default_browser_emulator_1.defaultBrowserEngine.id} profiles`,
                (0, verdict_1.publicSummary)(comparisons),
                runErrors.length ? `${runErrors.length} page errors (see the full report)` : '',
            ]
                .filter(Boolean)
                .join('\n');
            Fs.writeFileSync(Path.join(dir, 'doubleagent-summary.txt'), `${summary}\n`);
            Fs.writeFileSync(Path.join(dir, 'doubleagent-report.json'), JSON.stringify({
                chrome: engine.fullVersion,
                createdAt: new Date().toISOString(),
                runErrors,
                comparisons,
                results,
            }, null, 2));
            // eslint-disable-next-line no-console
            console.log(`${summary}\n\nFull report: ${Path.join(dir, 'doubleagent-report.json')} (local only)`);
        }
        await Fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => null);
        await Fs.promises.rm(doubleAgent_1.probesDataDir, { recursive: true, force: true }).catch(() => null);
    }, 60e3);
    it('loads every page in Hero and in the control', () => {
        // page errors are listed in the full report; the first ones show here
        expect(runErrors.slice(0, 5)).toEqual([]);
    });
    for (const profile of profiles) {
        it(`Hero as ${profile.id} does no worse than the control`, () => {
            const userAgentId = (0, doubleAgent_1.userAgentIdFor)(profile.id, default_browser_emulator_1.defaultBrowserEngine.id);
            const hero = results.hero[userAgentId];
            const control = results.control[userAgentId];
            expect(hero).toBeTruthy();
            expect(control).toBeTruthy();
            const comparison = (0, verdict_1.compare)(detector, { id: profile.id, matchesHost: profile.os === process.platform }, hero.checks, control.checks, baseline);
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
//# sourceMappingURL=doubleAgent.test.js.map
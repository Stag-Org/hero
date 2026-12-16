"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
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
const Fs = require("fs");
const Path = require("path");
const hero_testing_1 = require("@ulixee/hero-testing");
const default_browser_emulator_1 = require("@stag-org/default-browser-emulator");
const BrowserEngine_1 = require("@stag-org/default-browser-emulator/lib/BrowserEngine");
const chromePackages_1 = require("@stag-org/default-browser-emulator/lib/chromePackages");
const ControlBrowser_1 = require("../lib/ControlBrowser");
const DetectorServer_1 = require("../lib/DetectorServer");
const detectors_1 = require("../lib/detectors");
const verdict_1 = require("../lib/verdict");
const reportsDir_1 = require("../lib/reportsDir");
const runSuite = process.env.HERO_STEALTH_SCORE === '1';
const describeSuite = runSuite ? describe : describe.skip;
const baseline = JSON.parse(Fs.readFileSync(Path.join(__dirname, '..', 'baseline.json'), 'utf8')).knownFailures;
// One profile per operating system the default Chrome has emulator data for. The selector names the default
// Chrome's version: with several Chrome packages installed (the Chrome gate), Hero would pick any of them.
const chrome = `chrome = ${default_browser_emulator_1.defaultBrowserEngine.majorVersion}`;
const profiles = [
    { id: 'windows-11', userAgent: `~ windows = 11 & ${chrome}`, os: 'win32' },
    { id: 'mac-os-15', userAgent: `~ mac = 15 & ${chrome}`, os: 'darwin' },
];
const records = [];
const comparisons = [];
let engine;
let runCounter = 0;
function newRunId(label) {
    runCounter += 1;
    return `${label}-${runCounter}-${Date.now().toString(36)}`;
}
/**
 * What chromiumdash.appspot.com would answer for the latest stable Chrome: the highest version the Chrome package
 * pins for any operating system (Windows and Mac builds can be a patch ahead of Linux).
 */
function latestStableChrome() {
    const versions = [engine.fullVersion];
    for (const scope of chromePackages_1.chromePackageScopes) {
        try {
            // eslint-disable-next-line global-require,import/no-dynamic-require
            const pkg = require(`${scope}/${default_browser_emulator_1.defaultBrowserEngine.id}/package.json`);
            versions.push(pkg.fullVersion, ...Object.values(pkg.fullVersionOverridesByOs ?? {}));
            break;
        }
        catch {
            // try the next scope
        }
    }
    const parts = (version) => version.split('.').map(Number);
    return versions.filter(Boolean).sort((a, b) => {
        const [x, y] = [parts(a), parts(b)];
        for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
            if ((x[i] ?? 0) !== (y[i] ?? 0))
                return (y[i] ?? 0) - (x[i] ?? 0);
        }
        return 0;
    })[0];
}
function toChecks(detector, posted) {
    if (posted.error)
        throw new Error(`${detector.id}: the page could not collect results: ${posted.error}`);
    return detector.toChecks(posted.results);
}
describeSuite('Stealth Score', () => {
    beforeAll(() => {
        engine = new BrowserEngine_1.default(default_browser_emulator_1.defaultBrowserEngine);
    });
    afterAll(async () => {
        await hero_testing_1.Helpers.afterAll();
        if (!records.length)
            return;
        const dir = (0, reportsDir_1.default)();
        Fs.mkdirSync(dir, { recursive: true });
        const summary = [
            `Stealth Score: Chrome ${engine.fullVersion}, ${comparisons.length} detector runs`,
            (0, verdict_1.publicSummary)(comparisons),
        ].join('\n');
        Fs.writeFileSync(Path.join(dir, 'summary.txt'), `${summary}\n`);
        Fs.writeFileSync(Path.join(dir, 'report.json'), JSON.stringify({ chrome: engine.fullVersion, createdAt: new Date().toISOString(), comparisons, records }, null, 2));
        // eslint-disable-next-line no-console
        console.log(`${summary}\n\nFull report: ${Path.join(dir, 'report.json')} (local only)`);
    });
    for (const detector of detectors_1.detectors) {
        describe(`${detector.name}`, () => {
            let server;
            let controlChecks;
            beforeAll(async () => {
                server = new DetectorServer_1.default(detector, { chromeStableVersion: latestStableChrome() });
                await server.start();
                const control = new ControlBrowser_1.default(engine.executablePath);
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
                }
                finally {
                    await control.close();
                }
            }, 120e3);
            afterAll(async () => {
                await server?.close();
            });
            for (const profile of profiles) {
                it(`Hero as ${profile.id} does no worse than the control`, async () => {
                    expect(controlChecks).toBeTruthy();
                    const hero = new hero_testing_1.Hero({ userAgent: profile.userAgent });
                    hero_testing_1.Helpers.needsClosing.push(hero);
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
                    const comparison = (0, verdict_1.compare)(detector, { id: profile.id, matchesHost: profile.os === process.platform }, heroChecks, controlChecks, baseline);
                    comparisons.push(comparison);
                    if (detector.informational)
                        return;
                    // new failures: fix them, or add them to baseline.json with the issue that will fix them.
                    // fixed: remove their entries from baseline.json.
                    expect({ newFailures: comparison.newFailures, fixed: comparison.fixed }).toEqual({
                        newFailures: [],
                        fixed: [],
                    });
                }, 120e3);
            }
        });
    }
});
//# sourceMappingURL=detectors.test.js.map
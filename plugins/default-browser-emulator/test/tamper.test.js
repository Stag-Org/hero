"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * Can a page tell that a built-in function was replaced (#46)? The probe in assets/tamperProbes.ts inspects every
 * getter, setter and method a page or worker can reach, the way bot detectors look for "lies".
 *
 * Chrome itself sets the values it has a native control for, so those functions are not replaced and the probe must
 * not flag them: the user agent in pages and frames, cores in workers, and the network RTT. The other replacements
 * are listed in the test output; the emulator's README says why each one is still a script (cores and platform stay
 * in pages because a removed frame's navigator reports the host's values).
 */
const unblocked_agent_testing_1 = require("@ulixee/unblocked-agent-testing");
const browserUtils_1 = require("@ulixee/unblocked-agent-testing/browserUtils");
const Pool_1 = require("@stag-org/unblocked-agent/lib/Pool");
const Location_1 = require("@stag-org/unblocked-specification/agent/browser/Location");
const index_1 = require("../index");
const tamperProbes_1 = require("./assets/tamperProbes");
const logger = unblocked_agent_testing_1.TestLogger.forTest(module);
// Chrome reports the network RTT natively from 142 (lib/helpers/setNativeDeviceOverrides)
const nativeRtt = Number(index_1.defaultBrowserEngine.version.major) >= 142;
let server;
beforeAll(async () => {
    server = await unblocked_agent_testing_1.Helpers.runHttpsServer((req, res) => {
        if (req.url.startsWith('/tamper/worker.js')) {
            res.writeHead(200, { 'content-type': 'application/javascript' });
            return res.end((0, tamperProbes_1.tamperProbeWorkerScript)());
        }
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<html><body><h1>tamper probe</h1></body></html>');
    }, true);
});
afterAll(unblocked_agent_testing_1.Helpers.afterAll);
async function probe(pool) {
    const agent = pool.createAgent({ logger });
    try {
        const page = await agent.newPage();
        await page.goto(`${server.baseUrl}/tamper/page`);
        await page.waitForLoad(Location_1.LoadStatus.DomContentLoaded);
        return await page.evaluate((0, tamperProbes_1.tamperProbePageScript)('/tamper/worker.js'));
    }
    finally {
        await agent.close();
    }
}
function summary(report) {
    const lines = report.findings.map(x => `  ${x.name}: ${x.failed.join(', ')}`);
    for (const [object, keys] of Object.entries(report.ownProperties)) {
        lines.push(`  own properties on ${object}: ${keys.join(', ')}`);
    }
    return `${report.scope}: ${report.checkedFunctions} functions, ${report.findings.length} flagged\n${lines.join('\n')}`;
}
// Linux only, like coherence.test.ts: the probe walks every interface, and the clean run must find nothing
const describeOnLinux = process.platform === 'linux' ? describe : describe.skip;
describeOnLinux('a Chrome with no emulator', () => {
    let reports;
    beforeAll(async () => {
        const pool = new Pool_1.default({ defaultBrowserEngine: browserUtils_1.defaultBrowserEngine });
        unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
        await pool.start();
        reports = await probe(pool);
    });
    test('has nothing for the probe to flag', () => {
        expect(reports.page.checkedFunctions).toBeGreaterThan(1000);
        expect(reports.worker.checkedFunctions).toBeGreaterThan(200);
        expect(summary(reports.page)).toBe(summary({ ...reports.page, findings: [], ownProperties: {} }));
        expect(summary(reports.worker)).toBe(summary({ ...reports.worker, findings: [], ownProperties: {} }));
    });
});
describeOnLinux('a session with the default emulator', () => {
    let reports;
    beforeAll(async () => {
        const pool = new Pool_1.default({ plugins: [index_1.default] });
        unblocked_agent_testing_1.Helpers.onClose(() => pool.close(), true);
        await pool.start();
        reports = await probe(pool);
        // eslint-disable-next-line no-console
        console.log(`Replaced functions a page can detect:\n${summary(reports.page)}\n${summary(reports.worker)}`);
    });
    test('replaces none of the values Chrome sets natively', () => {
        const rtt = nativeRtt ? ['NetworkInformation.prototype.rtt'] : [];
        const pageNative = ['Navigator.prototype.userAgent', 'Navigator.prototype.appVersion', ...rtt];
        const workerNative = ['WorkerNavigator.prototype.hardwareConcurrency', ...rtt];
        const flagged = (report, names) => report.findings
            .filter(x => names.some(name => x.name.startsWith(`${name} `)))
            .map(x => `${x.name}: ${x.failed.join(', ')}`);
        expect(flagged(reports.page, pageNative)).toEqual([]);
        expect(flagged(reports.worker, workerNative)).toEqual([]);
    });
    test('leaves no own properties on navigator, screen and the like', () => {
        expect(reports.page.ownProperties).toEqual({});
        expect(reports.worker.ownProperties).toEqual({});
    });
});
//# sourceMappingURL=tamper.test.js.map
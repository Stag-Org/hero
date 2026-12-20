"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const child_process_1 = require("child_process");
const Fs = require("fs");
const Os = require("os");
const Path = require("path");
let tmpDir;
function runScript(script, env) {
    return (0, child_process_1.spawnSync)(process.execPath, [Path.join(__dirname, '../scripts', script)], {
        env: { ...process.env, ...env },
        encoding: 'utf8',
    });
}
beforeEach(() => {
    tmpDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'da-stacks-'));
});
afterEach(() => {
    Fs.rmSync(tmpDir, { recursive: true, force: true });
});
test('importing profiles exits 1 when it fails', () => {
    const { status, stderr } = runScript('0-importFoundationalProfiles.js', {
        DA_PROFILES_DATA_DIR: Path.join(tmpDir, 'missing'),
    });
    expect(stderr).toContain('ENOENT');
    expect(status).toBe(1);
});
test('collecting user agents to test exits 1 when it fails', () => {
    Fs.mkdirSync(Path.join(tmpDir, 'probe-buckets'));
    Fs.writeFileSync(Path.join(tmpDir, 'probe-buckets/tcp.json'), '[{"userAgentIds":');
    const { status, stderr } = runScript('2-collectUserAgentsToTest.js', {
        DA_PROBES_DATA_DIR: tmpDir,
    });
    expect(stderr).toContain('SyntaxError');
    expect(status).toBe(1);
});
//# sourceMappingURL=scripts.test.js.map
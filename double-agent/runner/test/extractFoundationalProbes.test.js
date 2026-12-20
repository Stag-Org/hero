"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Fs = require("fs");
const Os = require("os");
const Path = require("path");
const config_1 = require("@double-agent/config");
const GetAllPlugins = require("@double-agent/analyze/lib/getAllPlugins");
const extractFoundationalProbes_1 = require("../lib/extractFoundationalProbes");
const originalProbesDataDir = config_1.default.probesDataDir;
let tmpDir;
let probesDataDir;
let profilesDir;
function readTree(dir) {
    const files = {};
    for (const entry of Fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
        if (!entry.isFile())
            continue;
        const path = Path.join(entry.parentPath, entry.name);
        files[Path.relative(dir, path)] = Fs.readFileSync(path, 'utf8');
    }
    return files;
}
// a plugin making the given number of checks (like Probe.create, its initialize records their ids)
function plugin(id, checks, initialize) {
    const probes = Array.from({ length: checks }, (_, i) => ({ id: `${id}-${i}` }));
    return {
        id,
        initialize: initialize ??
            (() => {
                config_1.default.probeIdsMap[id] ??= {};
            }),
        probeBuckets: checks ? [{ layerId: `${id}-layer`, probes }] : [],
        probes,
        layers: [{ id: `${id}-layer`, name: id, pluginId: id }],
    };
}
beforeEach(() => {
    tmpDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'da-probes-'));
    profilesDir = Path.join(tmpDir, 'profiles');
    Fs.mkdirSync(Path.join(profilesDir, 'mac-os-15--chrome-1-0'), { recursive: true });
    // the current probes, in a git submodule
    probesDataDir = Path.join(tmpDir, 'probe-data');
    for (const dir of ['probes', 'probe-buckets', 'probe-ids']) {
        Fs.mkdirSync(Path.join(probesDataDir, dir), { recursive: true });
        Fs.writeFileSync(Path.join(probesDataDir, dir, 'http.json'), `{"old":"${dir}"}`);
    }
    Fs.writeFileSync(Path.join(probesDataDir, 'layers.json'), '[{"id":"old"}]');
    Fs.writeFileSync(Path.join(probesDataDir, '.git'), 'gitdir: ../.git/modules/probe-data\n');
    // Config reads DA_PROBES_DATA_DIR when first imported
    config_1.default.probesDataDir = probesDataDir;
});
afterEach(() => {
    jest.restoreAllMocks();
    config_1.default.probesDataDir = originalProbesDataDir;
    Fs.rmSync(tmpDir, { recursive: true, force: true });
});
test('keeps the current probes when a plugin fails', async () => {
    const before = readTree(probesDataDir);
    jest.spyOn(GetAllPlugins, 'default').mockReturnValue([
        plugin('http', 2),
        plugin('tls', 1, () => {
            throw new Error('tls failed');
        }),
    ]);
    await expect((0, extractFoundationalProbes_1.default)(profilesDir)).rejects.toThrow('tls failed');
    expect(readTree(probesDataDir)).toEqual(before);
    expect(Fs.readdirSync(tmpDir).sort()).toEqual(['probe-data', 'profiles']);
});
test('keeps the current probes when the profiles make no checks', async () => {
    const before = readTree(probesDataDir);
    jest.spyOn(GetAllPlugins, 'default').mockReturnValue([plugin('http', 0)]);
    await expect((0, extractFoundationalProbes_1.default)(profilesDir)).rejects.toThrow('No probes were generated');
    expect(readTree(probesDataDir)).toEqual(before);
    expect(Fs.readdirSync(tmpDir).sort()).toEqual(['probe-data', 'profiles']);
});
test('replaces the probes once every plugin has saved them', async () => {
    jest.spyOn(GetAllPlugins, 'default').mockReturnValue([plugin('tls', 1)]);
    await (0, extractFoundationalProbes_1.default)(profilesDir);
    const after = readTree(probesDataDir);
    expect(Object.keys(after).sort()).toEqual([
        '.git',
        'layers.json',
        'probe-buckets/tls.json',
        // probe ids are kept, so probes keep their ids
        'probe-ids/http.json',
        'probe-ids/tls.json',
        'probes/tls.json',
    ]);
    expect(JSON.parse(after['probes/tls.json'])).toEqual([{ id: 'tls-0' }]);
    expect(Fs.readdirSync(tmpDir).sort()).toEqual(['probe-data', 'profiles']);
});
//# sourceMappingURL=extractFoundationalProbes.test.js.map
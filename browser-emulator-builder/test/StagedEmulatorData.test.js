"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Fs = require("fs");
const Os = require("os");
const Path = require("path");
const StagedEmulatorData_1 = require("../lib/StagedEmulatorData");
/**
 * Emulator data generation fails closed (#179): nothing reaches the data folder unless every staged folder is
 * complete.
 */
let dataDir;
let realDir;
function writeComplete(dir) {
    Fs.mkdirSync(`${dir}/as-mac-os-15`, { recursive: true });
    for (const file of ['config.json', 'headers.json', 'window-base-framing.json']) {
        Fs.writeFileSync(`${dir}/${file}`, '{"new":true}');
    }
    for (const file of [...StagedEmulatorData_1.default.osFiles, ...StagedEmulatorData_1.default.engineOsFiles]) {
        Fs.writeFileSync(`${dir}/as-mac-os-15/${file}`, '{"new":true}');
    }
}
beforeEach(() => {
    const root = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'staged-emulator-data-'));
    dataDir = `${root}/data`;
    realDir = `${dataDir}/as-chrome-158-0`;
    Fs.mkdirSync(`${realDir}/as-mac-os-15`, { recursive: true });
    Fs.writeFileSync(`${realDir}/config.json`, '{"old":true}');
    Fs.writeFileSync(`${realDir}/as-mac-os-15/clienthello.json`, '{"old":true}');
});
afterEach(() => {
    Fs.rmSync(Path.dirname(dataDir), { recursive: true, force: true });
});
function stagingFolders() {
    return Fs.readdirSync(Path.dirname(dataDir)).filter(x => x.startsWith('.emulator-data-staging-'));
}
test('writes go to a staging copy until commit', () => {
    const staged = new StagedEmulatorData_1.default(dataDir);
    const stageDir = staged.stage(realDir, { hasEngine: true });
    expect(stageDir).not.toBe(realDir);
    expect(Fs.readFileSync(`${stageDir}/config.json`, 'utf8')).toBe('{"old":true}');
    writeComplete(stageDir);
    expect(Fs.readFileSync(`${realDir}/config.json`, 'utf8')).toBe('{"old":true}');
    staged.commit();
    expect(Fs.readFileSync(`${realDir}/config.json`, 'utf8')).toBe('{"new":true}');
    expect(Fs.readFileSync(`${realDir}/as-mac-os-15/codecs.json`, 'utf8')).toBe('{"new":true}');
    expect(stagingFolders()).toEqual([]);
});
test('incomplete or broken output is refused and the data is left as it was', () => {
    const staged = new StagedEmulatorData_1.default(dataDir);
    const stageDir = staged.stage(realDir, { hasEngine: true });
    writeComplete(stageDir);
    // a creator that failed halfway: one file missing, one cut short
    Fs.rmSync(`${stageDir}/as-mac-os-15/window-navigator.json`);
    Fs.writeFileSync(`${stageDir}/as-mac-os-15/codecs.json`, '{"new":');
    expect(() => staged.commit()).toThrow(/window-navigator.json is missing/);
    expect(() => staged.commit()).toThrow(/codecs.json is not valid JSON/);
    staged.discard();
    expect(Fs.readFileSync(`${realDir}/config.json`, 'utf8')).toBe('{"old":true}');
    expect(Fs.readdirSync(`${realDir}/as-mac-os-15`)).toEqual(['clienthello.json']);
    expect(stagingFolders()).toEqual([]);
});
test('a folder for a browser Hero does not launch needs only the network files', () => {
    const dir = `${dataDir}/as-chrome-60-0`;
    Fs.mkdirSync(`${dir}/as-mac-os-10-10`, { recursive: true });
    Fs.writeFileSync(`${dir}/config.json`, '{}');
    Fs.writeFileSync(`${dir}/headers.json`, '{}');
    expect(StagedEmulatorData_1.default.validate(dir, false)).toEqual([
        'as-mac-os-10-10/clienthello.json is missing',
        'as-mac-os-10-10/http2-session.json is missing',
    ]);
    for (const file of StagedEmulatorData_1.default.osFiles)
        Fs.writeFileSync(`${dir}/as-mac-os-10-10/${file}`, '{}');
    expect(StagedEmulatorData_1.default.validate(dir, false)).toEqual([]);
});
//# sourceMappingURL=StagedEmulatorData.test.js.map
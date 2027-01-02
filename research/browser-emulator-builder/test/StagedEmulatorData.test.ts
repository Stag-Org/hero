import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import StagedEmulatorData from '../lib/StagedEmulatorData';

/**
 * Emulator data generation fails closed (#179): nothing reaches the data folder unless every staged folder is
 * complete.
 */

let dataDir: string;
let realDir: string;

function writeComplete(dir: string): void {
  Fs.mkdirSync(`${dir}/as-mac-os-15`, { recursive: true });
  for (const file of ['config.json', 'headers.json', 'window-base-framing.json']) {
    Fs.writeFileSync(`${dir}/${file}`, '{"new":true}');
  }
  for (const file of [...StagedEmulatorData.osFiles, ...StagedEmulatorData.engineOsFiles]) {
    Fs.writeFileSync(`${dir}/as-mac-os-15/${file}`, '{"new":true}');
  }
  Fs.writeFileSync(`${dir}/as-mac-os-15/dom-polyfill-when-runtime-linux.json`, '{"new":true}');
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

function stagingFolders(): string[] {
  return Fs.readdirSync(Path.dirname(dataDir)).filter(x => x.startsWith('.emulator-data-staging-'));
}

test('writes go to a staging copy until commit', () => {
  const staged = new StagedEmulatorData(dataDir);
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
  const staged = new StagedEmulatorData(dataDir);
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
  expect(StagedEmulatorData.validate(dir, false)).toEqual([
    'as-mac-os-10-10/clienthello.json is missing',
    'as-mac-os-10-10/http2-session.json is missing',
  ]);
  for (const file of StagedEmulatorData.osFiles)
    Fs.writeFileSync(`${dir}/as-mac-os-10-10/${file}`, '{}');
  expect(StagedEmulatorData.validate(dir, false)).toEqual([]);
});

test('a failed later rename restores every previous folder before discard', () => {
  const staged = new StagedEmulatorData(dataDir);
  const other = Path.join(dataDir, 'as-chrome-159-0');
  Fs.cpSync(realDir, other, { recursive: true });
  writeComplete(staged.stage(realDir, { hasEngine: true }));
  const second = staged.stage(other, { hasEngine: true });
  writeComplete(second);
  const fs = require('fs') as typeof Fs;
  const rename = fs.renameSync;
  const fault = vi.spyOn(fs, 'renameSync').mockImplementation((src, dst) => {
    if (src === second) throw new Error('simulated rename failure');
    rename(src, dst);
  });
  try {
    expect(() => staged.commit()).toThrow('simulated rename failure');
  } finally {
    fault.mockRestore();
    staged.discard();
  }
  for (const dir of [realDir, other])
    expect(Fs.readFileSync(Path.join(dir, 'config.json'), 'utf8')).toBe('{"old":true}');
});

test('an old file does not stand in for one this run did not write', () => {
  const staged = new StagedEmulatorData(dataDir);
  writeComplete(realDir);
  Fs.cpSync(`${realDir}/as-mac-os-15`, `${realDir}/as-mac-os-14`, { recursive: true });
  const stageDir = staged.stage(realDir, { hasEngine: true, operatingSystemIds: ['mac-os-15'] });
  for (const file of [...StagedEmulatorData.osFiles, ...StagedEmulatorData.engineOsFiles]) {
    if (file !== 'window-navigator.json')
      Fs.writeFileSync(`${stageDir}/as-mac-os-15/${file}`, '{"newer":true}');
  }
  // mac-os-14 is not generated in this run: its folder is kept as it is
  expect(() => staged.commit()).toThrow(
    /^The generated emulator data is incomplete:\n- as-chrome-158-0: as-mac-os-15\/window-navigator.json is missing$/,
  );
  staged.discard();
});

test('a browser Hero launches needs a DOM polyfill for each operating system', () => {
  writeComplete(realDir);
  expect(StagedEmulatorData.validate(realDir, true)).toEqual([]);
  Fs.rmSync(`${realDir}/as-mac-os-15/dom-polyfill-when-runtime-linux.json`);
  // the workers' polyfill is another file
  Fs.writeFileSync(`${realDir}/as-mac-os-15/dom-polyfill-workers-when-runtime-linux.json`, '{}');
  expect(StagedEmulatorData.validate(realDir, true)).toEqual([
    'as-mac-os-15 has no dom-polyfill-when-runtime file (no DOM profiles?)',
  ]);
});

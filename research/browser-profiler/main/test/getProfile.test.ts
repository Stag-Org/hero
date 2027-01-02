import { cloneData } from '../scripts/cloneData';
import childProcess = require('child_process');
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import { gzipSync } from 'zlib';
import BrowserProfiler from '../index';

let profilesDir: string;
beforeAll(() => {
  profilesDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'profiles-'));
  vi.spyOn(BrowserProfiler, 'profilesDir', 'get').mockReturnValue(profilesDir);
});
afterAll(() => Fs.rmSync(profilesDir, { recursive: true, force: true }));

test('reads a profile saved only gzipped (#225)', () => {
  const userAgentId = 'mac-os-15--chrome-158-0';
  Fs.mkdirSync(Path.join(profilesDir, userAgentId));
  const profile = { userAgentId, data: { ttl: 64 } };
  Fs.writeFileSync(
    Path.join(profilesDir, userAgentId, 'tcp.json.gz'),
    gzipSync(JSON.stringify(profile)),
  );
  expect(BrowserProfiler.getProfile('tcp', userAgentId)).toEqual(profile);
});

test('a failed clone fails the calling script', () => {
  const spy = vi.spyOn(childProcess, 'spawnSync').mockReturnValue({ status: 128 } as any);
  try {
    expect(() => cloneData(profilesDir)).toThrow(/failed: 128/);
  } finally {
    spy.mockRestore();
  }
});

test('duplicate encodings, directories and prefix matches do not count as extra outputs', () => {
  const id = 'output-list';
  const dir = Path.join(profilesDir, id);
  const plugins = [
    { id: 'inactive', outputFiles: 1, pagesByAssignmentType: { Individual: [] } },
    { id: 'sample', outputFiles: 2, pagesByAssignmentType: { Individual: [{}] } },
  ] as any;
  expect(BrowserProfiler.findMissingPlugins(id, plugins)).toEqual(['sample']);
  Fs.mkdirSync(dir);
  for (const file of ['sample--one.json', 'sample--one.json.gz', 'sample-extra.json'])
    Fs.writeFileSync(Path.join(dir, file), '');
  Fs.mkdirSync(Path.join(dir, 'sample--fake.json'));
  expect(BrowserProfiler.isMissingPlugins(id, plugins, [])).toBe(true);
  expect(BrowserProfiler.isMissingPlugins(id, plugins, ['inactive'])).toBe(false);
  Fs.writeFileSync(Path.join(dir, 'sample--two.json'), '');
  expect(BrowserProfiler.findMissingPlugins(id, plugins)).toEqual([]);
});

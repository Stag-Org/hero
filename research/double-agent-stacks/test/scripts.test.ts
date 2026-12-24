import { spawnSync } from 'child_process';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';

let tmpDir: string;

function runScript(
  script: string,
  env: Record<string, string>,
): { status: number; stderr: string } {
  return spawnSync(process.execPath, [Path.join(__dirname, '../scripts', script)], {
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

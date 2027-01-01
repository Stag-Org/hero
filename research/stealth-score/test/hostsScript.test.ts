import { spawnSync } from 'child_process';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';

const script = Path.resolve(__dirname, '../scripts/hosts.sh');
const names =
  'double-agent.collect sub.double-agent.collect tls.double-agent.collect double-agent-external.collect';
const original = '##\n# Host Database\n##\n127.0.0.1\tlocalhost\n::1             localhost\n';

let dir: string;
let hostsFile: string;

beforeEach(() => {
  dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hosts-script-'));
  hostsFile = Path.join(dir, 'hosts');
});
afterEach(() => Fs.rmSync(dir, { recursive: true, force: true }));

function run(command: string): number | null {
  const env = { ...process.env, HOSTS_FILE: hostsFile };
  return spawnSync('bash', [script, command], { env }).status;
}
const read = (): string => Fs.readFileSync(hostsFile, 'utf8');

// the script is for macOS and Linux
describe.skipIf(process.platform === 'win32')('the DoubleAgent hosts script', () => {
  test('removal preserves an unrelated file without a final newline', () => {
    const input = '127.0.0.1 localhost';
    Fs.writeFileSync(hostsFile, input);
    expect(run('remove')).toBe(0);
    expect(read()).toBe(input);
  });

  test('adds the names once, and removing them restores the file', () => {
    Fs.writeFileSync(hostsFile, original);
    expect(run('status')).toBe(1);
    expect(run('add')).toBe(0);
    expect(read()).toBe(`${original}127.0.0.1 ${names}\n`);
    expect(run('status')).toBe(0);
    expect(run('add')).toBe(0);
    expect(read()).toBe(`${original}127.0.0.1 ${names}\n`);
    expect(run('remove')).toBe(0);
    expect(read()).toBe(original);
    expect(run('remove')).toBe(0);
    expect(read()).toBe(original);
  });

  test('adds only the missing names, on a line of their own', () => {
    Fs.writeFileSync(hostsFile, '127.0.0.1 localhost double-agent.collect');
    expect(run('add')).toBe(0);
    expect(read()).toBe(
      '127.0.0.1 localhost double-agent.collect\n' +
        '127.0.0.1 sub.double-agent.collect tls.double-agent.collect double-agent-external.collect\n',
    );
  });

  test('removes only its own names', () => {
    const others =
      '# 127.0.0.1 double-agent.collect\n10.0.0.5 double-agent.collect\n127.0.0.1 my-double-agent.collect\n';
    Fs.writeFileSync(
      hostsFile,
      `${others}127.0.0.1 mine.test double-agent.collect # keep\n::1 tls.double-agent.collect\n`,
    );
    expect(run('remove')).toBe(0);
    expect(read()).toBe(`${others}127.0.0.1 mine.test # keep\n`);
  });

  test('an unknown command changes nothing', () => {
    Fs.writeFileSync(hostsFile, original);
    expect(run('delete')).toBe(2);
    expect(read()).toBe(original);
  });
});

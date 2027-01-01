import * as Fs from 'node:fs';
import * as Os from 'node:os';
import * as Path from 'node:path';
import Config from '../config';
import Hosts from '../config/hosts';

let dir: string;
beforeEach(() => {
  dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'hero-config-'));
  vi.stubEnv('ULX_DATA_DIR', dir);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  Fs.rmSync(dir, { recursive: true, force: true });
});
test('prefers the entrypoint directory over the parent and working directory', () => {
  const local = Path.join(dir, 'project', 'src', '.ulixee');
  for (const file of [local, Path.join(dir, 'project', '.ulixee'), Path.join(dir, '.ulixee')]) {
    Fs.mkdirSync(file, { recursive: true });
  }
  expect(
    Config.findConfigDirectory({
      entrypoint: Path.join(dir, 'project', 'src', 'run.js'),
      workingDirectory: dir,
    }),
  ).toBe(local);
});
test('can save a config to a new nested directory', async () => {
  const path = Path.join(dir, 'new', '.ulixee');
  const config = new Config(path);
  config.datastoreOutDir = 'output';
  await config.save();
  expect(new Config(path).datastoreOutDir).toBe(Path.join(path, 'output'));
});
test('global hosts have stable identity and see updates from a separate writer', () => {
  const hosts = Hosts.global;
  expect(Hosts.global === hosts).toBe(true);
  const writer = new Hosts(hosts.directoryPath);
  writer.setVersionHost('1.2.3', 'localhost:4000');
  expect(Hosts.global.getVersionHost('1.2.3')).toBe('localhost:4000');
  writer.setVersionHost('1.2.3', null);
  expect(Hosts.global.getVersionHost('1.2.3')).toBeNull();
});
test('a shared nonrecursive watcher observes rewrites and closes with its last listener', async () => {
  const hosts = new Hosts(dir);
  const writer = new Hosts(dir);
  writer.setVersionHost('1.2.3', 'localhost:4000');
  const reader = new Hosts(dir);
  const fs = require('fs');
  const watch = vi.spyOn(fs, 'watch');
  const changed = vi.fn();
  reader.on('change', changed);
  try {
    const pending = reader.waitOn('change', undefined, 3000);
    writer.setVersionHost('1.2.3', 'localhost:4001');
    await pending;
    expect(reader.getVersionHost('1.2.3')).toBe('localhost:4001');
    expect(watch).toHaveBeenCalledTimes(1);
    expect(watch.mock.calls[0][1]).not.toMatchObject({ recursive: true });
    const close = vi.spyOn(watch.mock.results[0].value as Fs.FSWatcher, 'close');
    reader.off('change', changed);
    expect(close).toHaveBeenCalledOnce();
  } finally {
    reader.off('change', changed);
    for (const result of watch.mock.results) (result.value as Fs.FSWatcher)?.close();
    Fs.unwatchFile(Path.join(hosts.directoryPath, 'hosts'));
  }
});

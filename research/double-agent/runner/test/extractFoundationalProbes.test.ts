import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import Config from '@double-agent/config';
import * as GetAllPlugins from '@double-agent/analyze/lib/getAllPlugins';
import Plugin from '@double-agent/analyze/lib/Plugin';
import Probe from '@double-agent/analyze/lib/Probe';
import ExpectedValueCheck from '@double-agent/analyze/lib/checks/ExpectedValueCheck';
import extractFoundationalProbes from '../lib/extractFoundationalProbes';

const originalProbesDataDir = Config.probesDataDir;
let tmpDir: string;
let probesDataDir: string;
let profilesDir: string;

function readTree(dir: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const entry of Fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    const path = Path.join(entry.parentPath, entry.name);
    // the same keys on Windows
    files[Path.relative(dir, path).split(Path.sep).join('/')] = Fs.readFileSync(path, 'utf8');
  }
  return files;
}

// a plugin making the given number of checks (like Probe.create, its initialize records their ids)
function plugin(id: string, checks: number, initialize?: () => void): Plugin {
  const probes = Array.from({ length: checks }, (_, i) => ({ id: `${id}-${i}` }));
  return {
    id,
    initialize:
      initialize ??
      ((): void => {
        Config.probeIdsMap[id] ??= {};
      }),
    probeBuckets: checks ? [{ layerId: `${id}-layer`, probes }] : [],
    probes,
    layers: [{ id: `${id}-layer`, name: id, pluginId: id }],
  } as unknown as Plugin;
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
  (Config as { probesDataDir: string }).probesDataDir = probesDataDir;
});

afterEach(() => {
  vi.restoreAllMocks();
  (Config as { probesDataDir: string }).probesDataDir = originalProbesDataDir;
  Fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('keeps the current probes when a plugin fails', async () => {
  const before = readTree(probesDataDir);
  vi.spyOn(GetAllPlugins, 'default').mockReturnValue([
    plugin('http', 2),
    plugin('tls', 1, () => {
      throw new Error('tls failed');
    }),
  ]);

  await expect(extractFoundationalProbes(profilesDir)).rejects.toThrow('tls failed');

  expect(readTree(probesDataDir)).toEqual(before);
  expect(Fs.readdirSync(tmpDir).sort()).toEqual(['probe-data', 'profiles']);
});

test('keeps the current probes when the profiles make no checks', async () => {
  const before = readTree(probesDataDir);
  vi.spyOn(GetAllPlugins, 'default').mockReturnValue([plugin('http', 0)]);

  await expect(extractFoundationalProbes(profilesDir)).rejects.toThrow('No probes were generated');

  expect(readTree(probesDataDir)).toEqual(before);
  expect(Fs.readdirSync(tmpDir).sort()).toEqual(['probe-data', 'profiles']);
});

test('replaces the probes once every plugin has saved them', async () => {
  vi.spyOn(GetAllPlugins, 'default').mockReturnValue([plugin('tls', 1)]);

  await extractFoundationalProbes(profilesDir);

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

describe('checks that share a saved probe id (#906)', () => {
  const pluginId = 'shared-ids';
  const check = (path: string): ExpectedValueCheck =>
    new ExpectedValueCheck({}, { path }, 'value', 'value');
  const [a, b, c] = ['a', 'b', 'c'].map(check);

  function pluginWithChecks(onInitialize: () => void): Plugin {
    return plugin(pluginId, 1, onInitialize);
  }

  beforeEach(() => {
    Config.probeIdsMap[pluginId] = {
      [a.signature]: 'same-aaaa',
      [b.signature]: 'same-aaaa',
      [c.signature]: 'other-aaaa',
    };
  });
  afterEach(() => {
    delete Config.probeIdsMap[pluginId];
  });

  test('get ids of their own, and the other ids stay', async () => {
    vi.spyOn(GetAllPlugins, 'default').mockReturnValue([
      pluginWithChecks(() => {
        for (const x of [a, b, c]) Probe.create(x, pluginId);
      }),
    ]);
    await extractFoundationalProbes(profilesDir);
    const saved = JSON.parse(readTree(probesDataDir)[`probe-ids/${pluginId}.json`]);
    expect(saved[a.signature]).toBe('same-aaaa');
    expect(saved[c.signature]).toBe('other-aaaa');
    expect(new Set(Object.values(saved)).size).toBe(3);
  });

  test('fail the run when they come back', async () => {
    const before = readTree(probesDataDir);
    vi.spyOn(GetAllPlugins, 'default').mockReturnValue([
      pluginWithChecks(() => {
        Config.probeIdsMap[pluginId][b.signature] = 'same-aaaa';
      }),
    ]);
    await expect(extractFoundationalProbes(profilesDir)).rejects.toThrow('share a probe id');
    expect(readTree(probesDataDir)).toEqual(before);
  });
});

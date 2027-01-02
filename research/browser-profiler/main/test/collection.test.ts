import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import { gzipSync } from 'zlib';
import RealUserAgents from '@stag-org/real-user-agents';
import BrowserProfiler from '../index';
import BrowserStack from '../lib/BrowserStack';
import SeleniumRunners from '../lib/SeleniumRunners';

type IDoms = typeof import('../scripts/runBrowserstackDoms');
type ILocalDoms = typeof import('../scripts/runLocalDoms');

const scopes = [
  'http',
  'https',
  'https-dedicated-worker',
  'https-shared-worker',
  'https-service-worker',
  'https-iframe',
  'https-iframe-sandbox',
  'https-iframe-cross-domain',
];
let dataDir: string;

beforeEach(() => {
  dataDir ??= Fs.mkdtempSync(Path.join(Os.tmpdir(), 'collection-'));
  // set before the scripts, which keep paths from it, load
  vi.spyOn(BrowserProfiler, 'dataDir', 'get').mockReturnValue(dataDir);
  vi.spyOn(console, 'log').mockImplementation(() => null);
  Fs.rmSync(dataDir, { recursive: true, force: true });
  Fs.mkdirSync(`${dataDir}/profiles`, { recursive: true });
  Fs.mkdirSync(`${dataDir}/profiled-doms/browserstack`, { recursive: true });
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => Fs.rmSync(dataDir, { recursive: true, force: true }));

function writeDumps(dir: string, suffix: string, content: string): void {
  Fs.mkdirSync(dir, { recursive: true });
  for (const scope of scopes) {
    Fs.writeFileSync(
      `${dir}/browser-dom-environment--${scope}${suffix}.json.gz`,
      gzipSync(JSON.stringify(content)),
    );
  }
}

async function collectedDoms(): Promise<string[]> {
  vi.spyOn(BrowserStack, 'createAgent').mockResolvedValue({ browser: 'Chrome' } as any);
  const run = vi.spyOn(SeleniumRunners.prototype, 'singleAssignment').mockResolvedValue(false);
  await (require('../scripts/runBrowserstackDoms') as IDoms).default();
  return run.mock.calls.map(x => x[1]);
}

describe('a DOM pair', () => {
  const id = 'mac-os-15--chrome-143-0';
  const userAgentDir = () => `${dataDir}/profiles/${id}`;
  const pairDir = () => `${dataDir}/profiled-doms/browserstack/${id}--headed-selenium`;

  beforeEach(() => {
    writeDumps(userAgentDir(), '', 'first');
    writeDumps(pairDir(), '--1', 'first');
    writeDumps(pairDir(), '--2', 'second');
  });

  test('is kept while it is complete', async () => {
    expect(await collectedDoms()).toEqual([]);
  });

  test('is collected again when a dump links to a file that is gone', async () => {
    const dump = `${pairDir()}/browser-dom-environment--https--1.json.gz`;
    Fs.rmSync(dump);
    Fs.symlinkSync(`${dataDir}/gone.json.gz`, dump);
    expect(await collectedDoms()).toEqual([id]);
  });

  test('is collected again when a dump is cut short', async () => {
    const dump = `${pairDir()}/browser-dom-environment--https--2.json.gz`;
    Fs.writeFileSync(dump, Fs.readFileSync(dump).subarray(0, 12));
    expect(await collectedDoms()).toEqual([id]);
  });

  test('is collected again when the profile has newer dumps', async () => {
    writeDumps(userAgentDir(), '', 'collected again');
    expect(await collectedDoms()).toEqual([id]);
  });
});

test('a profile whose operating system is unknown does not stop the DOM batch', async () => {
  vi.spyOn(RealUserAgents, 'getBrowser').mockReturnValue({
    id: 'chrome-159-0',
    name: 'Chrome',
    version: { major: '159', minor: '0' },
  } as any);
  writeDumps(`${dataDir}/profiles/linux--chrome-159-0`, '', 'first');
  writeDumps(`${dataDir}/profiles/mac-os-15--chrome-159-0`, '', 'first');
  vi.spyOn(BrowserStack, 'getCapabilities').mockResolvedValue([
    { browser: 'chrome', browser_version: '159.0', os: 'OS X', os_version: 'Sequoia' },
  ]);
  const run = vi.spyOn(SeleniumRunners.prototype, 'singleAssignment').mockResolvedValue(false);
  await (require('../scripts/runBrowserstackDoms') as IDoms).default();
  expect(run.mock.calls.map(x => x[1])).toEqual(['mac-os-15--chrome-159-0']);
});

test('a browser is asked for by the version BrowserStack lists', async () => {
  vi.spyOn(BrowserStack, 'getCapabilities').mockResolvedValue([
    { browser: 'safari', browser_version: '16.0', os: 'OS X', os_version: 'Ventura' },
  ]);
  const os = RealUserAgents.getOperatingSystem('mac-os-13');
  const agent = await BrowserStack.createAgent(os, {
    id: 'safari-16-1',
    name: 'Safari',
    version: { major: '16', minor: '1' },
  } as any);
  expect(agent).toMatchObject({
    browser: 'Safari',
    browser_version: '16.0',
    os_version: 'Ventura',
  });
  const other = { id: 'safari-16-2', name: 'Safari', version: { major: '16', minor: '2' } };
  expect(await BrowserStack.createAgent(os, other as any)).toBe(null);
});

test('Safari without shared workers is profiled without the DOM', async () => {
  const agents = ['safari-15-6', 'safari-16-3'].map(browserId => ({
    browserId,
    operatingSystemId: 'mac-os-13',
  }));
  vi.spyOn(RealUserAgents, 'all').mockReturnValue(agents as any);
  vi.spyOn(BrowserStack, 'createAgent').mockResolvedValue({ browser: 'Safari' } as any);
  const run = vi.spyOn(SeleniumRunners.prototype, 'singleAssignment').mockResolvedValue(true);
  await require('../scripts/runBrowserstack').default();
  const pluginIds = Object.fromEntries(run.mock.calls.map(x => [x[1], x[2].rerunPluginIds]));
  const withDom = pluginIds['mac-os-13--safari-16-3'];
  expect(withDom).toContain('browser-dom-environment');
  expect(pluginIds['mac-os-13--safari-15-6']).toEqual(
    withDom.filter(x => x !== 'browser-dom-environment'),
  );

  writeDumps(`${dataDir}/profiles/mac-os-12--safari-15-6`, '', 'first');
  expect(await collectedDoms()).not.toContain('mac-os-12--safari-15-6');
});

test('a local DOM capture is complete with every dump of its run', async () => {
  const { localDomsExist } = require('../scripts/runLocalDoms') as ILocalDoms;
  const folder = `${dataDir}/profiled-doms/local/linux--chrome-158-0--headless-devtools`;
  writeDumps(folder, '--1', 'dump');
  expect(await localDomsExist(folder, 1)).toBe(true);
  expect(await localDomsExist(folder, 2)).toBe(false);
  // an interrupted run moved the worker's dump, not the window's
  Fs.rmSync(`${folder}/browser-dom-environment--https--1.json.gz`);
  expect(await localDomsExist(folder, 1)).toBe(false);
});

test('a Linux host has an operating system id without a version', () => {
  const { getLocalOsId } = require('../scripts/runLocalDoms') as ILocalDoms;
  const platform = vi.spyOn(require('os'), 'platform').mockReturnValue('linux');
  try {
    expect(getLocalOsId()).toBe('linux');
  } finally {
    platform.mockRestore();
  }
});

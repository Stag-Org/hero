import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import { gzipSync } from 'zlib';
import BrowserProfiler from '@stag-org/unblocked-browser-profiler';

let root: string;
let profileData: string;

beforeAll(() => {
  root = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'generate-emulator-data-'));
  profileData = `${root}/browser-profile-data`;
  for (const name of ['instance', 'location', 'window'])
    write(`dom-bridges/path-patterns/${name}-variations.json`, patterns);
  for (const name of ['devtools', 'headless', 'browserstack'])
    write(`dom-bridges/path-patterns/${name}-indicators.json`, patterns);
  Fs.mkdirSync(`${profileData}/profiled-doms/browserstack`, { recursive: true });
  Fs.mkdirSync(`${profileData}/profiled-doms/local`, { recursive: true });
  // read before the modules that keep paths and patterns from it load
  vi.spyOn(BrowserProfiler, 'dataDir', 'get').mockReturnValue(profileData);
});
afterAll(() => {
  Fs.chmodSync(`${root}/emulator-data/browserEngineOptions.json`, 0o644);
  Fs.rmSync(root, { recursive: true, force: true });
});

const patterns = {
  added: [],
  removed: [],
  changed: [],
  changedOrder: [],
  extraAdded: [],
  extraChanged: [],
};

function write(file: string, data: unknown): void {
  const path = `${profileData}/${file}`;
  Fs.mkdirSync(Path.dirname(path), { recursive: true });
  const json = JSON.stringify(data);
  Fs.writeFileSync(path, file.endsWith('.gz') ? gzipSync(json) : json);
}

test('DOM polyfills are complete only with every runtime, Linux and workers included', () => {
  const DomPolyfillJson = require('../lib/json-creators/DomPolyfill')
    .default as typeof import('../lib/json-creators/DomPolyfill').default;
  const browserId = 'chrome-158-0';
  const userAgentId = `mac-os-26--${browserId}`;
  const dataDir = `${root}/as-${browserId}`;
  const osDir = `${dataDir}/as-mac-os-26`;
  Fs.mkdirSync(osDir, { recursive: true });
  const addPolyfill = (name: string): void => Fs.writeFileSync(`${osDir}/${name}.json`, '{}');
  const hasAll = (): boolean =>
    DomPolyfillJson.hasAllDomPolyfills(browserId, dataDir, [userAgentId]);

  write(`profiles/${userAgentId}/browser-dom-environment--https-dedicated-worker.json.gz`, {});
  write(`profiled-doms/browserstack/mac-os-10--${browserId}--headed-selenium/x.json`, {});
  addPolyfill('dom-polyfill-when-runtime-mac-os-10-15');
  expect(hasAll()).toBe(false);
  addPolyfill('dom-polyfill-when-runtime-mac-os-10');
  expect(hasAll()).toBe(true);

  const local = `profiled-doms/local/linux--${browserId}--headless-devtools`;
  write(`${local}/browser-dom-environment--https--1.json.gz`, {});
  expect(hasAll()).toBe(false);
  addPolyfill('dom-polyfill-when-runtime-linux');
  expect(hasAll()).toBe(true);

  // the emulated browser has no dump of this worker, so there is no polyfill to make for it
  write(`${local}/browser-dom-environment--https-shared-worker--1.json.gz`, {});
  expect(hasAll()).toBe(true);
  write(`${local}/browser-dom-environment--https-dedicated-worker--1.json.gz`, {});
  expect(hasAll()).toBe(false);
  addPolyfill('dom-polyfill-workers-when-runtime-linux');
  expect(hasAll()).toBe(true);
});

test('the engine options and the folders are published together, without Linux profiles', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => null);
  const errors = vi.spyOn(console, 'error').mockImplementation(() => null);
  // a browser Hero does not launch needs only these
  for (const osId of ['windows-10', 'linux']) {
    const dir = `profiles/${osId}--chrome-60-0`;
    write(`${dir}/tls-clienthello.json`, { data: { clientHello: { version: 'TLS 1.3' } } });
    write(`${dir}/http2-session.json`, { data: { sessions: [] } });
    for (const id of ['http-basic-headers', 'http-websockets', 'http-xhr', 'http-assets'])
      write(`${dir}/${id}.json`, { data: [] });
  }
  const emulatorData = `${root}/emulator-data`;
  Fs.mkdirSync(emulatorData);
  // can't be written in place
  Fs.writeFileSync(`${emulatorData}/browserEngineOptions.json`, '"old"', { mode: 0o444 });
  require('../paths').emulatorDataDir = emulatorData;
  vi.stubEnv('BROWSER_ID', 'chrome-60-0');
  try {
    require('../scripts/generateEmulatorData');
    await vi.waitFor(() => {
      const isPublished = Fs.existsSync(`${emulatorData}/as-chrome-60-0/config.json`);
      expect(isPublished || errors.mock.calls.length > 0).toBe(true);
    });
  } finally {
    vi.unstubAllEnvs();
  }
  await new Promise(setImmediate);

  const engines = JSON.parse(Fs.readFileSync(`${emulatorData}/browserEngineOptions.json`, 'utf8'));
  expect.soft(engines[0]).toHaveProperty('majorVersion');
  expect.soft(errors).not.toHaveBeenCalled();
  expect
    .soft(Fs.readdirSync(`${emulatorData}/as-chrome-60-0`).filter(x => x.startsWith('as-')))
    .toEqual(['as-windows-10']);
});

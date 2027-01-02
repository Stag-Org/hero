import * as Fs from 'fs';
import * as Http from 'http';
import { AddressInfo } from 'net';
import * as Path from 'path';
import axios from 'axios';
import { Builder } from 'selenium-webdriver';
import { Agent } from '@stag-org/unblocked-agent';
import UserAgentGenerator from '../data-generators/UserAgentGenerator';
import importDarwinToMacOsVersionMap from '../scripts/importDarwinToMacOsVersionMap';
import importOsVersions from '../scripts/importOsVersions';
import updateStableChromeVersions from '../scripts/updateStableChromeVersions';

const fixtures: { [urlPart: string]: string } = {};
let server: Http.Server;
let written: { [file: string]: any };

beforeAll(async () => {
  server = Http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    const key = decodeURIComponent(req.url!.slice(1));
    res.end(`<!DOCTYPE html><body>${fixtures[key] ?? ''}</body>`);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
});
afterAll(() => new Promise(resolve => server.close(resolve)));

beforeEach(() => {
  written = {};
  vi.spyOn(Fs.promises, 'writeFile').mockImplementation(async (file, data) => {
    written[Path.basename(String(file))] = JSON.parse(String(data));
  });
});
afterEach(() => vi.restoreAllMocks());

// The importers open their sites by address: serve the fixture whose key is in the address instead
function serveFixtures(pages: { [urlPart: string]: string }): void {
  Object.assign(fixtures, pages);
  const newPage = Agent.prototype.newPage;
  vi.spyOn(Agent.prototype, 'newPage').mockImplementation(async function (this: Agent, ...args) {
    const page = await newPage.apply(this, args);
    const goto = page.goto.bind(page);
    page.goto = (url, ...rest) => {
      const key = Object.keys(pages).find(x => url.includes(x));
      if (!key) throw new Error(`No fixture for ${url}`);
      const { port } = server.address() as AddressInfo;
      return goto(`http://127.0.0.1:${port}/${key}`, ...rest);
    };
    return page;
  });
}

test('a Darwin table cell that spans rows stays in its own column', async () => {
  serveFixtures({
    Darwin: `<table class="wikitable">
      <tr><th>Version</th><th>Notes</th><th>Release date</th></tr>
      <tr><td>90.0.0</td><td rowspan="2">macOS 75.0</td><td>September 16</td></tr>
      <tr><td>90.1.0</td><td>October 28</td></tr>
      <tr><td>90.2.0</td><td>macOS 75.2</td><td>December 11</td></tr>
    </table>`,
  });
  await importDarwinToMacOsVersionMap();
  expect(written['darwinToMacOsVersionMap.json']).toMatchObject({
    '90.0.0': '75.0',
    '90.1.0': '75.0',
    '90.2.0': '75.2',
  });
});

test('OS release tables keep the columns of cells that span rows', async () => {
  serveFixtures({
    robservatory: `<table>
      <tr><th>Year</th><th>Date</th><th>Days</th><th>Version</th></tr>
      <tr><td rowspan="4">2044</td><td rowspan="3">May 13</td><td rowspan="2">49</td><td>74.5</td></tr>
      <tr><td>73.6.7</td></tr>
      <tr><td>67</td><td>72.7.5</td></tr>
      <tr><td>Mar 7</td><td>28</td><td>74.4</td></tr>
    </table>`,
    List_of_Microsoft_Windows_versions: `<table class="wikitable"><tbody>
      <tr><th>Name</th><th>Codename</th><th>Release date</th></tr>
      <tr><td>Windows 71 version 24H2</td><td rowspan="2">Germanium</td><td>2044-10-01</td></tr>
      <tr><td>Windows 71 version 24H3</td><td>2045-10-01</td><td>General</td></tr>
      <tr><td rowspan="3">Windows 72 version 26H1</td><td>Bromine</td><td>2046-02-10</td></tr>
      <tr><td>Windows nested</td><td>2046-03-01</td><td>x</td></tr>
      <tr><td>Windows nested</td><td>2046-04-01</td><td>x</td></tr>
      <tr><td>Windows 73 version 27H1</td><td>Krypton</td><td>2047-02-10</td></tr>
    </tbody></table>`,
  });
  const before = JSON.parse(
    Fs.readFileSync(require.resolve('../data/manual/osReleaseDates.json'), 'utf8'),
  );
  await importOsVersions();
  const added = Object.fromEntries(
    Object.entries(written['osReleaseDates.json']).filter(([key]) => !(key in before)),
  );
  expect(added).toEqual({
    'mac-os-74-5': '2044-05-13',
    'mac-os-73-6-7': '2044-05-13',
    'mac-os-72-7-5': '2044-05-13',
    'mac-os-74-4': '2044-03-07',
    'windows-71-0-24H2': '2044-10-01',
    'windows-71-0-24H3': '2045-10-01',
    'windows-72-0-26H1': '2046-02-10',
    'windows-73-0-27H1': '2047-02-10',
  });
});

test.each([[['150.0.8000.10', '150.0.8001.20']], [['150.0.8001.20', '150.0.8000.10']]])(
  'a stable release lists the patches of its newest build only: %s',
  async versions => {
    vi.spyOn(console, 'log').mockImplementation(() => null);
    vi.spyOn(axios, 'get').mockResolvedValue({
      data: Object.fromEntries(versions.map(x => [x, { mac: 'x', linux: 'x', win32: 'x' }])),
    });
    await updateStableChromeVersions();
    expect(written['stableChromeVersions.json']).toEqual([
      {
        id: 'chrome-150-0',
        name: 'chrome',
        majorVersion: 150,
        buildVersion: 8001,
        stablePatchesByOs: { mac: [20], win: [20], linux: [20] },
      },
    ]);
  },
);

test("one record's observed patch is not added to the release or to other records", async () => {
  const release = {
    id: 'chrome-150-0',
    name: 'chrome',
    majorVersion: 150,
    buildVersion: 8000,
    stablePatchesByOs: { win: [10], mac: [], linux: [] },
  };
  const ua = (patch: string): string =>
    `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.${patch} Safari/537.36`;
  await UserAgentGenerator.run({
    userAgents: [
      { id: 'a', osId: 'windows-10', string: ua('8000.11') },
      { id: 'b', osId: 'windows-11', string: ua('0.0') },
    ],
    stableChromeVersions: [release],
    chromiumBuildVersions: [],
    marketshare: { byOsId: {}, byBrowserId: {} },
  } as any);
  const agents = written['userAgentsById.json'];
  expect(agents['windows-10--chrome-150-0'].stablePatchVersions).toEqual([10, 11]);
  expect(agents['windows-11--chrome-150-0'].stablePatchVersions).toEqual([10]);
  expect(release.stablePatchesByOs.win).toEqual([10]);
});

test('a macOS name without a known version is left for a later import', async () => {
  vi.stubEnv('BROWSERSTACK_USER', 'user');
  vi.stubEnv('BROWSERSTACK_ACCESS_KEY', 'key');
  vi.stubEnv('BROWSER_ID', '');
  vi.spyOn(console, 'log').mockImplementation(() => null);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => null);
  // the tunnel's class can't be replaced in place: hand the importer a fake one
  const localPath = require.resolve('browserstack-local');
  require('browserstack-local');
  require.cache[localPath]!.exports = {
    Local: class {
      start = (_options: unknown, done: () => void): void => done();
      stop = (done: () => void): void => done();
    },
  };
  const importBrowserstackUserAgents = require('../scripts/importBrowserstackUserAgents')
    .default as () => Promise<void>;
  const capability = { browser: 'safari', browser_version: '96.0', os: 'OS X' };
  vi.spyOn(axios, 'get').mockResolvedValue({
    data: [
      { ...capability, os_version: 'Unnamed Hills' },
      { ...capability, os_version: 'Tahoe' },
    ],
  });
  const element = { getText: async () => 'the user agent' };
  vi.spyOn(Builder.prototype, 'build').mockReturnValue({
    get: async () => null,
    wait: () => Object.assign(Promise.resolve(element), element),
    quit: async () => null,
  } as any);
  const save = vi.spyOn(require('fs') as typeof Fs, 'writeFileSync').mockImplementation(() => null);
  try {
    await importBrowserstackUserAgents();
  } finally {
    vi.unstubAllEnvs();
  }
  const saved: { id: string; osId: string }[] = JSON.parse(String(save.mock.calls[0][1]));
  expect(saved.filter(x => x.id.startsWith('Safari-96.0'))).toEqual([
    { id: 'Safari-96.0--OS X-Tahoe', string: 'the user agent', osId: 'mac-os-26' },
  ]);
  expect(String(warn.mock.calls[0][0])).toContain('Unnamed Hills');
});

import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import { gzipSync } from 'zlib';
import BrowserProfiler from '@stag-org/unblocked-browser-profiler';
import BrowserstackIndicatorExtractor from '../lib/extractors/BrowserstackIndicatorExtractor';
import foreachBridgeSet from '../lib/foreachBridgeSet';
import WindowChangeExtractor from '../lib/extractors/WindowChangeExtractor';

let dataDir: string;
beforeAll(() => {
  dataDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'dom-bridges-'));
  vi.spyOn(BrowserProfiler, 'dataDir', 'get').mockReturnValue(dataDir);
  vi.spyOn(console, 'log').mockImplementation(() => null);
});
afterAll(() => Fs.rmSync(dataDir, { recursive: true, force: true }));

function writeDoms(folder: string, ...doms: object[]): void {
  const dir = `${dataDir}/profiled-doms/${folder}`;
  Fs.mkdirSync(dir, { recursive: true });
  for (const [i, window] of doms.entries()) {
    Fs.writeFileSync(
      `${dir}/browser-dom-environment--https--${i + 1}.json.gz`,
      gzipSync(JSON.stringify({ data: { window } })),
    );
  }
}

test('raw mappings compare each folder with its own pair and keep removed values', () => {
  const browser = 'mac-os-26--chrome-158-0';
  // BrowserStack's sessions differ from each other in `session`; the local machine's differ in `run`
  writeDoms(
    `browserstack/${browser}--headed-selenium`,
    { source: 'browserstack', session: 1, run: 0 },
    { source: 'browserstack', session: 2, run: 0 },
  );
  const local = { source: 'local', session: 0, run: 1, localOnly: 'here' };
  for (const features of ['headed-devtools', 'headed-nodevtools', 'headless-devtools'])
    writeDoms(`local/${browser}--${features}`, local, { ...local, run: 2 });
  // Docker profiles headless Chrome only
  writeDoms('local/linux--chrome-158-0--headless-devtools', local, local);
  Fs.mkdirSync(`${dataDir}/dom-bridges/raw-mappings`, { recursive: true });

  require('../scripts/generateRawMappings');

  const load = (name: string): any =>
    JSON.parse(Fs.readFileSync(`${dataDir}/dom-bridges/raw-mappings/${name}.json`, 'utf8'));
  expect(Object.keys(load('instance-to-instance').changed).sort()).toEqual([
    'window.run',
    'window.session',
  ]);
  expect(load('headed-to-headless').changed).toEqual({});
  expect(load('headed-to-headless').allFileKeys).toHaveLength(1);
  expect(load('nodevtools-to-devtools').changed).toEqual({});
  const localToBrowserstack = load('local-to-browserstack');
  expect(localToBrowserstack.changed).toHaveProperty(['window.source']);
  expect(localToBrowserstack.removed).toEqual({
    'window.localOnly': { lhs: { fileKeys: 'ALL', value: 'here' } },
  });
});

test('a dump that was cut off is skipped, unless many are', () => {
  const folders = Array.from(
    { length: 12 },
    (_, i) => `windows-10--chrome-${i + 100}-0--headed-selenium`,
  );
  for (const folder of folders) writeDoms(`browserstack/${folder}`, { run: 1 }, { run: 2 });
  const cutOff = (folder: string): void => {
    const path = `${dataDir}/profiled-doms/browserstack/${folder}/browser-dom-environment--https--2.json.gz`;
    Fs.writeFileSync(path, Fs.readFileSync(path).subarray(0, 30));
  };
  const compared = (): string[] => {
    const keys: string[] = [];
    foreachBridgeSet('https', ['instance', 'instance'], key => keys.push(key));
    return keys;
  };
  const all = compared();
  cutOff(folders[0]);
  expect(compared()).toHaveLength(all.length - 1);
  cutOff(folders[1]);
  cutOff(folders[2]);
  expect(compared).toThrow('have a truncated dump');
});

test('the scroll position, scroll bars and BrowserStack languages reach the patterns', () => {
  const paths = [
    'window.scrollX._$value',
    'window.scrollY._$value',
    'window.scrollbars.visible._$value',
    'window.navigator.languages.0._$value',
    'window.navigator.languages.length._$value',
  ];
  const windowExtractor = new WindowChangeExtractor({});
  windowExtractor.evaluate(paths);
  expect(windowExtractor.toJSON().extraChanged).toEqual([
    'window.scrollX',
    'window.scrollY',
    'window.scrollbars.visible',
  ]);
  const browserstackExtractor = new BrowserstackIndicatorExtractor({});
  browserstackExtractor.evaluate(paths);
  expect(browserstackExtractor.toJSON()).toMatchObject({
    extraAdded: ['window.navigator.languages'],
    extraChanged: ['window.navigator.languages.length'],
  });
});

import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import BrowserData, { extractPolyfillFilename } from '../lib/BrowserData';

// The worker polyfill for this host is picked like the page polyfill: by OS name, then the closest version (#305).
const realOsMeta = BrowserData.localOsMeta;
let dir: string;

beforeEach(() => {
  dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'worker-polyfill-'));
  for (const runtime of ['linux', 'mac-os-14', 'mac-os-26']) {
    Fs.writeFileSync(Path.join(dir, `dom-polyfill-workers-when-runtime-${runtime}.json`), '{}');
    Fs.writeFileSync(Path.join(dir, `dom-polyfill-when-runtime-${runtime}.json`), '{}');
  }
});

afterEach(() => {
  BrowserData.localOsMeta = realOsMeta;
  Fs.rmSync(dir, { recursive: true, force: true });
});

test('a macOS host gets the worker polyfill of the closest macOS version', () => {
  BrowserData.localOsMeta = { name: 'mac-os', version: '26' };
  expect(extractPolyfillFilename(dir, 'dom-polyfill-workers-when-runtime')).toBe(
    'dom-polyfill-workers-when-runtime-mac-os-26.json',
  );
  expect(extractPolyfillFilename(dir, 'dom-polyfill-when-runtime')).toBe(
    'dom-polyfill-when-runtime-mac-os-26.json',
  );
});

test('a Linux host gets the Linux worker polyfill', () => {
  BrowserData.localOsMeta = { name: 'linux', version: '' };
  expect(extractPolyfillFilename(`${dir}/`, 'dom-polyfill-workers-when-runtime')).toBe(
    'dom-polyfill-workers-when-runtime-linux.json',
  );
});

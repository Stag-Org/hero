import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import { gzipSync } from 'zlib';
import getFoundationWorkerDoms from '../lib/getFoundationWorkerDoms';

// Workers on a macOS host get a polyfill too (#305): the builder reads each runtime's worker dumps from the local
// DOM profiles, Linux and every macOS version.
test('reads the worker dumps of Linux and macOS hosts', () => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'local-doms-'));
  try {
    const write = (folder: string, kind: string): void => {
      Fs.mkdirSync(Path.join(dir, folder), { recursive: true });
      const file = Path.join(dir, folder, `browser-dom-environment--https-${kind}--1.json.gz`);
      Fs.writeFileSync(file, gzipSync(JSON.stringify({ data: { self: { folder } } })));
    };
    write('linux--chrome-158-0--headless-devtools', 'dedicated-worker');
    write('mac-os-26--chrome-158-0--headless-devtools', 'dedicated-worker');
    write('mac-os-26--chrome-158-0--headless-devtools', 'service-worker');
    // not a runtime's own profile, or another browser
    write('mac-os-26--chrome-158-0--headed-nodevtools', 'shared-worker');
    write('mac-os-15--chrome-143-0--headless-devtools', 'dedicated-worker');
    write('windows-11--chrome-158-0--headless-devtools', 'dedicated-worker');

    const doms = getFoundationWorkerDoms('chrome-158-0', dir);
    expect(Object.keys(doms).sort()).toEqual(['linux', 'mac-os-26', 'windows-11']);
    expect(Object.keys(doms['windows-11'])).toEqual(['dedicated-worker']);
    expect(Object.keys(doms['mac-os-26']).sort()).toEqual(['dedicated-worker', 'service-worker']);
    expect(doms['mac-os-26']['dedicated-worker']).toEqual({
      self: { folder: 'mac-os-26--chrome-158-0--headless-devtools' },
    });
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});

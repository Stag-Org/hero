import { execFileSync } from 'child_process';
import * as Fs from 'fs';
import * as Os from 'os';
import * as Path from 'path';
import RealUserAgents from '../index';
import findUaClientHintsPlatformVersion from '../lib/findUaClientHintsPlatformVersion';
import getLocalOperatingSystemMeta from '../lib/getLocalOperatingSystemMeta';
import { convertMacOsVersionString } from '../lib/OsUtils';

const packageDir = Path.join(__dirname, '..');

describe('popular', () => {
  const [first, second] = RealUserAgents.all().sort((a, b) => b.marketshare - a.marketshare);

  test('stops once the selected agents reach the share', () => {
    expect(RealUserAgents.popular(first.marketshare)).toEqual([first]);
    expect(RealUserAgents.popular(0)).toEqual([]);
  });

  test('adds the next agent when the share is not reached', () => {
    expect(RealUserAgents.popular(first.marketshare + 0.01)).toEqual([first, second]);
  });
});

describe('macOS 27', () => {
  test('a point release belongs to mac-os-27', () => {
    expect(convertMacOsVersionString('27.2')).toBe('27');
  });

  test('a macOS 27 host is not taken for macOS 26', () => {
    expect(getLocalOperatingSystemMeta('darwin', '27.2.0')).toEqual({
      name: 'mac-os',
      version: '27',
    });
    expect(getLocalOperatingSystemMeta('darwin', '25.5.0').version).toBe('26');
  });

  test.each(['26', '27'])('macOS %s has platform versions for its client hints', major => {
    const versions = findUaClientHintsPlatformVersion(`mac-os-${major}`);
    expect(versions).toContain(`${major}.0.0`);
    for (const version of versions) expect(version).toMatch(new RegExp(`^${major}\\.\\d+\\.\\d+$`));
    const agents = RealUserAgents.where({ operatingSystemId: `mac-os-${major}` }).filter(
      x => x.browserName === 'Chrome',
    );
    expect(agents.length).toBeGreaterThan(0);
    for (const agent of agents) expect(agent.uaClientHintsPlatformVersions).toEqual(versions);
  });
});

test('a local data directory also supplies the operating system mappings', () => {
  const dir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'real-user-agents-'));
  try {
    for (const name of ['lib', 'data']) {
      Fs.cpSync(Path.join(packageDir, name), Path.join(dir, name), {
        recursive: true,
        filter: path => !path.endsWith('.ts') && !path.includes('external-raw'),
      });
    }
    Fs.copyFileSync(Path.join(packageDir, 'paths.json'), Path.join(dir, 'paths.json'));
    Fs.symlinkSync(
      Path.join(packageDir, 'node_modules'),
      Path.join(dir, 'node_modules'),
      'junction',
    );
    const localMappings = Path.join(dir, 'local', 'os-mappings');
    Fs.cpSync(Path.join(dir, 'data', 'os-mappings'), localMappings, { recursive: true });
    Fs.writeFileSync(Path.join(dir, 'paths.local.json'), '{"data":"./local"}');
    Fs.writeFileSync(Path.join(localMappings, 'macOsVersionAliasMap.json'), '{"26.*":"26-local"}');
    Fs.writeFileSync(Path.join(localMappings, 'darwinToMacOsVersionMap.json'), '{"25.0.0":"99"}');

    const output = execFileSync(
      process.execPath,
      [
        '-e',
        `const { convertMacOsVersionString } = require('./lib/OsUtils');
        const getMeta = require('./lib/getLocalOperatingSystemMeta').default;
        console.log(JSON.stringify([convertMacOsVersionString('26.1'), getMeta('darwin', '25.0.0').version]));`,
      ],
      { cwd: dir, encoding: 'utf8' },
    );
    expect(JSON.parse(output)).toEqual(['26-local', '99']);
  } finally {
    Fs.rmSync(dir, { recursive: true, force: true });
  }
});

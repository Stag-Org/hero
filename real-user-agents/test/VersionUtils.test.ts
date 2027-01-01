import findVersions from '../lib/findUaClientHintsPlatformVersion';
import UserAgent from '../lib/UserAgent';
import { findClosestVersionMatch } from '../lib/VersionUtils';
import getLocalOperatingSystemMeta from '../lib/getLocalOperatingSystemMeta';

test('a release list includes its exact base version', () => {
  expect(findVersions('mac-os-15')).toContain('15.0.0');
});

test('it should findClosestVersionMatch even if minor is not matched', async () => {
  const versionMatch1 = findClosestVersionMatch('10-16', ['11']);
  const versionMatch2 = findClosestVersionMatch('11-2', ['11']);
  const versionMatch3 = findClosestVersionMatch('11-3', ['11']);
  const versionMatch4 = findClosestVersionMatch('11-4', ['11']);

  expect(versionMatch1).toBe('11');
  expect(versionMatch2).toBe('11');
  expect(versionMatch3).toBe('11');
  expect(versionMatch4).toBe('11');
}, 60e3);

test('it should work with monteray', async () => {
  const OsMeta = getLocalOperatingSystemMeta('darwin', '500.0.0');
  expect(OsMeta.version.split('-').map(Number)[0]).toBeGreaterThanOrEqual(11);
});

test('a Windows 11 host is told apart from Windows 10 by its build number (#184)', () => {
  // Os.release() on Windows 10 and 11: both report kernel 10.0
  expect(getLocalOperatingSystemMeta('win32', '10.0.19045')).toEqual({
    name: 'windows',
    version: '10',
  });
  expect(getLocalOperatingSystemMeta('win32', '10.0.22000')).toEqual({
    name: 'windows',
    version: '11',
  });
  expect(getLocalOperatingSystemMeta('win32', '10.0.26100')).toEqual({
    name: 'windows',
    version: '11',
  });
  expect(getLocalOperatingSystemMeta('win32', '6.1.7601')).toEqual({
    name: 'windows',
    version: '7',
  });
});

test('missing optional version fields survive JSON round trips', () => {
  const { browserBaseVersion } = new UserAgent({ browserBaseVersion: [12, 0, null, 0] } as any);
  expect(browserBaseVersion[2]).toBeUndefined();
  expect(browserBaseVersion[3]).toBe(0);
});

import { browserIdFromCapability } from '../lib/BrowserUtils';
import OsMarketshareGenerator from '../data-generators/OsMarketshareGenerator';
import local from '../lib/getLocalOperatingSystemMeta';

test('preserves Safari minor versions and the Edge convention', () => {
  expect(browserIdFromCapability('safari', '26.4')).toBe('safari-26-4');
  expect(browserIdFromCapability('edge', '132.1')).toBe('edge-132-0');
});
test('macOS marketing labels preserve their numeric release', () => {
  const shares = new OsMarketshareGenerator({
    osVersions: { results: { macOS: ['100'], Windows: ['0'] } },
    macVersions: { results: { 'macOS Big Sur 10.16': ['100'] } },
    winVersions: { results: {} },
  } as any);
  expect(shares.get('mac-os-11')).toBe(100);
});
test('Darwin builds fall back to existing releases', () => {
  expect(local('darwin', '5.1.1')).toEqual(local('darwin', '5.1'));
  expect(local('darwin', '23.2')).toEqual(local('darwin', '23.2.0'));
});

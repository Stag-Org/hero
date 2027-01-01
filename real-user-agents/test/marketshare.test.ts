import OsMarketshareGenerator from '../data-generators/OsMarketshareGenerator';

test('combined desktop Mac share includes all aliases of a release', () => {
  const shares = new OsMarketshareGenerator({
    osVersions: { results: { Windows: ['70'], 'OS X': ['20'], macOS: ['10'] } },
    macVersions: { results: { 'macOS 99': ['20'], 'OS X 99.0': ['80'] } },
    winVersions: { results: { Win11: ['100'] } },
  } as any);
  expect(shares.get('mac-os-99-0')).toBe(30);
  expect(shares.get('windows-11')).toBe(70);
});

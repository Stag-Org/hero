import { Readable } from 'node:stream';
import { readMonthlyShares } from '../scripts/updateStatcounterData';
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

test('monthly shares require both months and include actual zeroes', async () => {
  const read = (csv: string) =>
    readMonthlyShares(Readable.from(['Date,Share\n' + csv]), '2026-11', '2026-12');
  await expect(read('2026-12,0\n2026-11,0.20\n')).resolves.toEqual({ Share: ['0.20', '0'] });
  await expect(read('2026-11,0.20\n')).rejects.toThrow('Missing');
  await expect(read('2026-11,0.20\n2026-12,\n')).rejects.toThrow('Invalid');
  await expect(read('2026-11,0.20\n2026-12,0,more\n')).rejects.toThrow();
});
test('transport errors reject the update', async () => {
  const input = new Readable({
    read() {
      this.destroy(new Error('interrupted'));
    },
  });
  await expect(readMonthlyShares(input, 'a', 'b')).rejects.toThrow('interrupted');
});

test('weights each month before averaging desktop shares', () => {
  const reports = {
    osVersions: { results: { Windows: ['80', '40'], macOS: ['20', '60'] } },
    macVersions: { results: { 'macOS 99': ['0', '100'] } },
    winVersions: { results: { Win11: ['100', '0'] } },
  } as any;
  const result = new OsMarketshareGenerator(reports);
  expect(Object.values(result.toJSON()).sort()).toEqual([30, 40]);
  reports.winVersions.fromMonthYear = 'unrelated';
  expect(() => new OsMarketshareGenerator(reports)).toThrow('different months');
});

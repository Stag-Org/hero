import '@stag-org/commons/lib/SourceMapSupport';
import * as Fs from 'fs';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import axios from 'axios';
import csvParser = require('csv-parser');
import moment from 'moment';
import { readFileAsJson } from '@stag-org/commons/lib/fileUtils';
import { getDataFilePath } from '../lib/paths';
import { IStatcounterMarketshare } from '../data';

export default async function updateStatcounterData(): Promise<void> {
  const query = {
    device_hidden: ['desktop'].join('+'),
    region_hidden: 'US',
    granularity: 'monthly',
    'multi-device': true,
    csv: 1,
    fromMonthYear: moment().subtract(1, 'month').format('YYYY-MM'),
    toMonthYear: moment().format('YYYY-MM'),
  };
  const stats = ['os_combined', 'macos_version', 'windows_version', 'browser_version'];
  for (const stat of stats) {
    const filePath = getDataFilePath(`external-raw/statcounter/${stat}.json`);
    const data = await readFileAsJson<IStatcounterMarketshare>(filePath);
    if (data && moment().isSame(moment(data.lastModified), 'month')) {
      console.log(`Data still current for ${stat}`);
      continue;
    }

    const response = await axios.get('https://gs.statcounter.com/chart.php', {
      params: {
        ...query,
        statType_hidden: stat,
      },
      responseType: 'stream',
    });

    const results = await readMonthlyShares(response.data, query.fromMonthYear, query.toMonthYear);
    const updated: IStatcounterMarketshare = {
      fromMonthYear: query.fromMonthYear,
      toMonthYear: query.toMonthYear,
      lastModified: new Date().toISOString(),
      results,
    };
    await Fs.promises.writeFile(filePath, `${JSON.stringify(updated, null, 2)}\n`);
    console.log(`SAVED TO ${filePath}`);
  }
}

// Refuse incomplete downloads before recording the current month as up to date.
export async function readMonthlyShares(
  input: Readable,
  from: string,
  to: string,
): Promise<IStatcounterMarketshare['results']> {
  const rows = new Map<string, Record<string, string>>();
  await pipeline(input, csvParser({ strict: true }), async source => {
    for await (const row of source) {
      if (row.Date !== from && row.Date !== to) continue;
      if (rows.has(row.Date)) throw new Error('Duplicate month ' + row.Date);
      rows.set(row.Date, row);
    }
  });
  const first = rows.get(from);
  const second = rows.get(to);
  if (!first || !second) throw new Error('Missing monthly observations');
  const keys = Object.keys(first).filter(key => key !== 'Date');
  if (!keys.length) throw new Error('No market share columns');
  const results: IStatcounterMarketshare['results'] = Object.create(null);
  for (const key of keys) {
    const pair: [string, string] = [first[key], second[key]];
    if (
      pair.some(
        value =>
          !value?.trim() ||
          !Number.isFinite(Number(value)) ||
          Number(value) < 0 ||
          Number(value) > 100,
      )
    ) {
      throw new Error('Invalid market share for ' + key);
    }
    results[key] = pair;
  }
  return results;
}

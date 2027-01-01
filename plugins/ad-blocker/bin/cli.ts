#!/usr/bin/env node
import { parseEnvPath } from '@stag-org/commons/lib/envUtils';
import { defaultLists, knownLists, updateLists } from '../lib/FilterLists';

const usage = `Usage: hero-ad-blocker update [--data-dir <dir>] [list ...]

Downloads filter lists for Hero's blockAds option into <dir>/ad-blocker and compiles them.
Run it where Core runs, again whenever you want newer lists (or set ULX_AD_BLOCK_REFRESH_HOURS).

  list        ${Object.keys(knownLists).join(', ')}, or the URL of a list in EasyList syntax.
              Default: ${defaultLists.join(' ')}. Run it once for each set of lists sessions use.
  --data-dir  Core's data directory. Default: ULX_DATA_DIR, or <tmp>/.ulixee (Core's default).`;

async function main(argv: string[]): Promise<void> {
  const [command, ...rest] = argv;
  if (command !== 'update') {
    console.log(usage);
    process.exitCode = command && !['help', '--help', '-h'].includes(command) ? 1 : 0;
    return;
  }
  // a non-empty path always parses
  let dataDir = parseEnvPath(process.env.ULX_DATA_DIR || '<TMP>/.ulixee') as string;
  const lists: string[] = [];
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--data-dir' || arg.startsWith('--data-dir=')) {
      const value = arg === '--data-dir' ? rest[++i] : arg.slice('--data-dir='.length);
      if (!value?.trim() || value.startsWith('--'))
        throw new Error('--data-dir requires a directory');
      dataDir = parseEnvPath(value) ?? dataDir;
    } else lists.push(rest[i]);
  }
  const result = await updateLists(dataDir, lists.length ? lists : defaultLists);
  console.log(
    `Compiled ${result.networkFilters} network filters from ${Object.keys(result.lists).join(
      ', ',
    )} into ${result.engineFile}`,
  );
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message ?? error);
  process.exitCode = 1;
});

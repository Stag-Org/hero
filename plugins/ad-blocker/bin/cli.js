#!/usr/bin/env node
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const envUtils_1 = require("@stag-org/commons/lib/envUtils");
const FilterLists_1 = require("../lib/FilterLists");
const usage = `Usage: hero-ad-blocker update [--data-dir <dir>] [list ...]

Downloads filter lists for Hero's blockAds option into <dir>/ad-blocker and compiles them.
Run it where Core runs, again whenever you want newer lists (or set ULX_AD_BLOCK_REFRESH_HOURS).

  list        ${Object.keys(FilterLists_1.knownLists).join(', ')}, or the URL of a list in EasyList syntax.
              Default: ${FilterLists_1.defaultLists.join(' ')}. Run it once for each set of lists sessions use.
  --data-dir  Core's data directory. Default: ULX_DATA_DIR, or <tmp>/.ulixee (Core's default).`;
async function main(argv) {
    const [command, ...rest] = argv;
    if (command !== 'update') {
        // eslint-disable-next-line no-console
        console.log(usage);
        process.exitCode = command && !['help', '--help', '-h'].includes(command) ? 1 : 0;
        return;
    }
    // a non-empty path always parses
    let dataDir = (0, envUtils_1.parseEnvPath)(process.env.ULX_DATA_DIR ?? '<TMP>/.ulixee');
    const lists = [];
    for (let i = 0; i < rest.length; i += 1) {
        if (rest[i] === '--data-dir')
            dataDir = (0, envUtils_1.parseEnvPath)(rest[(i += 1)]) ?? dataDir;
        else if (rest[i].startsWith('--data-dir=')) {
            dataDir = (0, envUtils_1.parseEnvPath)(rest[i].split('=')[1]) ?? dataDir;
        }
        else
            lists.push(rest[i]);
    }
    const result = await (0, FilterLists_1.updateLists)(dataDir, lists.length ? lists : FilterLists_1.defaultLists);
    // eslint-disable-next-line no-console
    console.log(`Compiled ${result.networkFilters} network filters from ${Object.keys(result.lists).join(', ')} into ${result.engineFile}`);
}
main(process.argv.slice(2)).catch(error => {
    // eslint-disable-next-line no-console
    console.error(error.message ?? error);
    process.exitCode = 1;
});
//# sourceMappingURL=cli.js.map
#!/usr/bin/env node

// Checks that every package a release publishes has the release version, and depends on the others
// at that version. Run it from the repository root; the version defaults to lerna.json's:
//   node tools/repo-tools/bin/release-version-check.js [version]
// The Release workflow runs it; test/releaseVersionCheck.test.js runs it on a mismatched fixture.

const { readFileSync } = require('fs');
const { checkReleaseVersions } = require('../releaseVersionCheck');

const rootDir = process.cwd();
const version =
  process.argv[2] || JSON.parse(readFileSync(`${rootDir}/lerna.json`, 'utf8')).version;
const { packages, mismatches } = checkReleaseVersions(rootDir, version, process.argv[3]);

for (const { file, message } of mismatches) {
  console.log(
    process.env.GITHUB_ACTIONS ? `::error file=${file}::${message}` : `${file}: ${message}`,
  );
}
if (mismatches.length) process.exit(1);

console.log(
  `All ${packages.length} published packages are ${version}: ${packages.map(x => x.manifest.name).join(', ')}`,
);

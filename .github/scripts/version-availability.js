// A fresh Release must not reuse any package from an earlier, incomplete publication.
// Publish Packages has its own retry path for an existing release.
const { spawnSync } = require('node:child_process');
const { readPublishedPackages } = require('../../tools/repo-tools/releaseVersionCheck');

function checkVersion(name, version) {
  const result = spawnSync(
    'npm',
    ['view', name, 'versions', '--json', '--registry', 'https://npm.pkg.github.com'],
    { encoding: 'utf8' },
  );
  if (result.error) throw result.error;
  let versions;
  try {
    versions = JSON.parse(result.stdout);
  } catch {
    throw new Error('Could not read the registry response for ' + name);
  }
  // A package can be new to the registry. Only a definite not-found response qualifies.
  if (result.status !== 0 && versions?.error?.code === 'E404') return;
  if (
    result.status !== 0 ||
    !Array.isArray(versions) ||
    !versions.length ||
    versions.some(value => typeof value !== 'string' || !value)
  ) {
    throw new Error('Could not confirm published versions for ' + name);
  }
  if (versions.includes(version)) throw new Error(name + '@' + version + ' is already published');
}

const candidate = process.argv[2];
const packages = readPublishedPackages(process.cwd());
if (!candidate || !packages.length)
  throw new Error('Expected a release version and publication inventory');
for (const { manifest } of packages) checkVersion(manifest.name, candidate);

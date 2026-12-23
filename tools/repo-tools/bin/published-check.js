#!/usr/bin/env node

// Fails when tools/repo-tools has changed since its version was published: a change needs a new version, or
// DoubleAgent keeps installing the old code under the same number. An unpublished version passes. Needs read
// access to GitHub Packages (~/.npmrc). Not a bin of the package.
const { spawnSync } = require('child_process');
const Fs = require('fs');
const Os = require('os');
const Path = require('path');
const { packageDifferences } = require('../publishedCheck');

const packageDir = Path.join(__dirname, '..');
// publishConfig.registry: tools/repo-tools has no .npmrc naming the registry for the @stag-org scope
const {
  name,
  version,
  publishConfig: { registry },
} = JSON.parse(Fs.readFileSync(Path.join(packageDir, 'package.json'), 'utf8'));

function npm(args, cwd) {
  const result = spawnSync('npm', [...args, '--registry', registry], {
    cwd,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  return { ok: result.status === 0, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function packAndExtract(spec, into) {
  Fs.mkdirSync(into, { recursive: true });
  const packed = npm(['pack', spec, '--json', '--pack-destination', into], into);
  if (!packed.ok) throw new Error(`npm pack ${spec} failed:\n${packed.stderr}`);
  const [{ filename }] = JSON.parse(packed.stdout);
  const tar = spawnSync('tar', ['xzf', Path.join(into, Path.basename(filename))], { cwd: into });
  if (tar.status !== 0) throw new Error(`could not extract ${filename}`);
  return Path.join(into, 'package');
}

const view = npm(['view', `${name}@${version}`, 'version'], packageDir);
if (!view.ok && !view.stderr.includes('E404')) {
  console.error(`Could not look up ${name}@${version}:\n${view.stderr}`); // eslint-disable-line no-console
  process.exit(1);
}
// npm answers an unknown version of a known package with nothing, and an unknown package with E404
if (!view.ok || !view.stdout.trim()) {
  console.log(`${name}@${version} is not published yet: nothing to compare`); // eslint-disable-line no-console
  process.exit(0);
}

const workDir = Fs.mkdtempSync(Path.join(Os.tmpdir(), 'repo-tools-published-'));
try {
  const publishedDir = packAndExtract(`${name}@${version}`, Path.join(workDir, 'published'));
  const localDir = packAndExtract(packageDir, Path.join(workDir, 'local'));
  const differences = packageDifferences(publishedDir, localDir);
  if (differences.length) {
    // eslint-disable-next-line no-console
    console.error(
      `${name}@${version} is published, but tools/repo-tools has changed since. Bump its version ` +
        `(tools/repo-tools/package.json) and run the "Publish repo-tools" workflow after merging:\n` +
        differences.map(x => `  ${x}`).join('\n'),
    );
    process.exitCode = 1;
  } else {
    console.log(`tools/repo-tools matches the published ${name}@${version}`); // eslint-disable-line no-console
  }
} finally {
  Fs.rmSync(workDir, { recursive: true, force: true });
}

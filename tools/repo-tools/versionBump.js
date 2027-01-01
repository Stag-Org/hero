const { writeFileSync, readFileSync } = require('fs');
const { spawnSync } = require('child_process');
const { readWorkspaceGlobs } = require('./workspaces');

const baseDir = process.cwd();
const pkgJson = readFileSync(`${baseDir}/package.json`, 'utf-8');
function defaultBump() {
  const current = workspaces.length
    ? JSON.parse(readFileSync(`${baseDir}/lerna.json`, 'utf8')).version
    : JSON.parse(pkgJson).version;
  return current?.includes('-') ? 'prerelease' : 'patch';
}
const workspaces = readWorkspaceGlobs(baseDir).filter(
  x => !x.startsWith('..') && !x.includes('/build'),
);

// a failed child process fails the bump (#248)
function check(result, command) {
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} exited with ${result.status ?? result.signal}`);
  }
}

function restorePackageJson() {
  console.log('Restoring Package.json');
  writeFileSync(`${baseDir}/package.json`, pkgJson);
}

(async () => {
  if (!workspaces.length) {
    const versionArgs = [process.argv[2] ?? defaultBump()];
    check(
      spawnSync('pnpm', ['version', ...versionArgs, '--no-git-tag-version'], {
        cwd: baseDir,
        stdio: 'inherit',
      }),
      'pnpm version',
    );
    return;
  }

  // lerna-lite finds the packages in package.json's "workspaces" (lerna.json has useWorkspaces), not in
  // pnpm-workspace.yaml, so they are written there while it runs
  console.log('Listing the workspaces in package.json for lerna at: ', baseDir);
  const modified = JSON.parse(pkgJson);
  modified.workspaces = workspaces;
  writeFileSync(`${baseDir}/package.json`, JSON.stringify(modified, null, 2));
  process.once('beforeExit', restorePackageJson);
  process.once('exit', restorePackageJson);
  process.once('SIGINT', restorePackageJson);
  process.once('SIGTERM', restorePackageJson);
  const result = spawnSync(
    'pnpm',
    [
      'exec',
      'lerna',
      'version',
      process.argv[2] ?? defaultBump(),
      '--conventional-commits',
      // CHANGELOG.md at the root is the only changelog, written by hand (RELEASING.md)
      '--no-changelog',
      '--no-push',
      '--exact',
      '--force-publish',
    ],
    { cwd: baseDir, stdio: 'inherit' },
  );
  restorePackageJson();
  check(result, 'lerna version');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

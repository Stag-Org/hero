// pnpm run lint [--fix]: Biome's lint and format check on the workspace it runs in (the repository root, or
// research/). It is given the tracked sources: TypeScript compiles in place and the .js written beside each .ts is
// gitignored, but so are the JavaScript sources themselves (tracked with git add -f), so Biome's own .gitignore
// support would skip them too. The root leaves research/ to its own run. In CI it runs `biome ci`, which reports
// on the pull request.
const { execFileSync, spawnSync } = require('child_process');
const Path = require('path');
const { existsSync } = require('fs');

const root = process.cwd();
const repoRoot = Path.resolve(__dirname, '..');
const fix = process.argv.includes('--fix');

const files = execFileSync(
  'git',
  ['ls-files', '-z', '--', '*.ts', '*.js', '*.cjs', '*.mjs', '*.json', '*.jsonc'],
  { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
)
  .split('\0')
  .filter(file => file && !file.endsWith('.d.ts'))
  .filter(file => root !== repoRoot || !file.startsWith('research/'))
  .filter(file => existsSync(file));

// the Biome of the repository root, also for research/
const biome = require.resolve('@biomejs/biome/bin/biome', { paths: [repoRoot] });
const command = fix
  ? ['check', '--write']
  : process.env.CI
    ? ['ci', '--reporter=github']
    : ['check'];

// In batches on Windows, which limits the length of a command line. Elsewhere in one run: each run of Biome scans
// the whole project first (its type-aware rules need the module graph), so batches cost a scan each.
const batchSize = process.platform === 'win32' ? 200 : files.length;
let failed = false;
for (let i = 0; i < files.length; i += batchSize) {
  const batch = files.slice(i, i + batchSize);
  const result = spawnSync(
    process.execPath,
    [biome, ...command, '--no-errors-on-unmatched', '--files-ignore-unknown=true', ...batch],
    { cwd: root, stdio: 'inherit' },
  );
  if (result.status !== 0) failed = true;
}
if (failed) process.exitCode = 1;

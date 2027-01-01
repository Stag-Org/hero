// Whether a change can affect the research tools (#59), for Lint and Test's research job: a file under research/,
// the emulator data, the root's build setup, or a product package research/ links (research/pnpm-workspace.yaml's
// link: overrides) or one those depend on, outside its tests and docs.
//
//   git diff --name-only --no-renames -z BASE...HEAD | node .github/scripts/research-affected.js --null   (prints true or false)
const Fs = require('fs');
const Path = require('path');
const { readWorkspaceGlobs } = require('../../tools/repo-tools/workspaces');

const root = Path.resolve(__dirname, '../..');

// the root's files the research install and build read
const sharedFiles = [
  /^package\.json$/,
  /^pnpm-lock\.yaml$/,
  /^pnpm-workspace\.yaml$/,
  /^tsconfig[^/]*\.json$/,
  /^vitest\.[^/]+\.(js|mjs)$/,
  /^biome\.jsonc$/,
  /^scripts\/(lint|remove-stale-output)\.js$/,
  /^tools\/repo-tools\//,
  /^\.github\/workflows\/lint-and-test\.yml$/,
  /^\.github\/scripts\/research-affected\.js$/,
];

function rootPackages(rootDir) {
  const packages = new Map();
  for (const glob of readWorkspaceGlobs(rootDir)) {
    const dirs = glob.endsWith('/*')
      ? Fs.readdirSync(Path.join(rootDir, glob.slice(0, -2))).map(
          sub => `${glob.slice(0, -2)}/${sub}`,
        )
      : [glob];
    for (const dir of dirs) {
      const packageJson = Path.join(rootDir, dir, 'package.json');
      if (Fs.existsSync(packageJson))
        packages.set(JSON.parse(Fs.readFileSync(packageJson, 'utf8')).name, dir);
    }
  }
  return packages;
}

// the product folders research/ uses: its link: overrides and their workspace dependencies, transitively
function linkedProductDirs(rootDir = root) {
  const workspace = Fs.readFileSync(Path.join(rootDir, 'research', 'pnpm-workspace.yaml'), 'utf8');
  const packages = rootPackages(rootDir);
  const dirs = new Set();
  const pending = [...workspace.matchAll(/^\s+'?([^':\s]+)'?:\s*link:\.\.\/(\S+)/gm)].map(
    x => x[2],
  );
  while (pending.length) {
    const dir = pending.pop().replace(/\/$/, '');
    if (dirs.has(dir)) continue;
    dirs.add(dir);
    const { dependencies = {} } = JSON.parse(
      Fs.readFileSync(Path.join(rootDir, dir, 'package.json'), 'utf8'),
    );
    for (const name of Object.keys(dependencies)) {
      if (packages.has(name)) pending.push(packages.get(name));
    }
  }
  return [...dirs];
}

function researchAffected(files, rootDir = root) {
  const productDirs = linkedProductDirs(rootDir);
  return files.some(file => {
    if (file.startsWith('research/') || file === 'research' || file === 'emulator-data')
      return true;
    if (sharedFiles.some(x => x.test(file))) return true;
    const dir = productDirs.find(x => file.startsWith(`${x}/`));
    if (!dir) return false;
    const inPackage = file.slice(dir.length + 1);
    // a package's own tests and docs don't change what research/ runs
    return !/(^|\/)test\//.test(inPackage) && !inPackage.endsWith('.md');
  });
}

module.exports = { researchAffected, linkedProductDirs };

if (require.main === module) {
  const delimiter = process.argv.includes('--null') ? '\0' : '\n';
  const files = Fs.readFileSync(0, 'utf8').split(delimiter).filter(Boolean);
  console.log(researchAffected(files) ? 'true' : 'false');
}

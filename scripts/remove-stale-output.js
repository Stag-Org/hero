// Run by `pnpm run tsc` before compiling: TypeScript compiles in place (#59), so deleting or renaming x.ts leaves
// its x.js, x.d.ts and x.js.map behind, and Vitest would still run a stale x.test.js. This deletes such leftovers.
//
// Only what the compiler provably wrote goes: an ignored x.js.map whose sources name x.ts, with the x.d.ts beside
// it and the x.js if that is still the compiler's, when x.ts is gone. A .js you wrote yourself (ignored until you
// "git add -f" it) stays: it has no such map, or it was written after the map, and the script warns about it.
// The injected scripts have no maps; see below. Tracked files are never touched, nor anything in node_modules or
// build output.
const { execFileSync } = require('child_process');
const Fs = require('fs');
const Path = require('path');

const skippedFolders = ['node_modules', 'build', 'build-dist', 'dist'];
const injectedScripts = 'plugins/default-browser-emulator/injected-scripts';

function removeStaleOutput(root) {
  const git = args =>
    execFileSync('git', ['ls-files', '-z', ...args], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    })
      .split('\0')
      .filter(Boolean);

  // --directory keeps git out of node_modules, but it also folds a folder holding only ignored files (one whose
  // sources were all deleted or moved) into one "dir/" entry, and leaves out a folder that also holds an untracked
  // file. List the ignored files inside those folders too (#368).
  const ignored = git([
    '--others',
    '--ignored',
    '--exclude-standard',
    '--directory',
    '--no-empty-directory',
  ]);
  const untracked = git(['--others', '--exclude-standard', '--directory', '--no-empty-directory']);
  const folders = [...ignored, ...untracked].filter(
    x =>
      x.endsWith('/') &&
      !x.split('/').some(part => part.startsWith('.') || skippedFolders.includes(part)),
  );
  const ignoredFiles = new Set(ignored.filter(x => !x.endsWith('/')));
  if (folders.length) {
    const inFolders = git([
      '--others',
      '--ignored',
      '--exclude-standard',
      '--',
      ...folders,
      ...skippedFolders.map(x => `:(exclude,glob)**/${x}/**`),
      ':(exclude,glob)**/.*/**',
    ]);
    for (const file of inFolders) ignoredFiles.add(file);
  }

  function compiledFrom(mapFile, tsName) {
    try {
      const { sources } = JSON.parse(Fs.readFileSync(Path.join(root, mapFile), 'utf8'));
      return Array.isArray(sources) && sources.some(x => Path.basename(x) === tsName);
    } catch {
      return false;
    }
  }

  // A stale map does not make x.js the compiler's: whoever turned x.ts into JavaScript may have written or edited
  // x.js and not yet "git add -f" it (#370). tsc ends x.js with its map's comment and writes both together.
  function stillCompiled(jsFile, mapFile) {
    try {
      const js = Fs.readFileSync(Path.join(root, jsFile), 'utf8');
      if (!js.trimEnd().endsWith(`//# sourceMappingURL=${Path.basename(mapFile)}`)) return false;
      const written = file => Fs.statSync(Path.join(root, file)).mtimeMs;
      return written(jsFile) - written(mapFile) < 2e3;
    } catch {
      return false;
    }
  }

  let removed = 0;
  for (const mapFile of ignoredFiles) {
    if (!mapFile.endsWith('.js.map')) continue;
    const base = mapFile.slice(0, -'.js.map'.length);
    if (Fs.existsSync(Path.join(root, `${base}.ts`))) continue;
    if (!compiledFrom(mapFile, `${Path.basename(base)}.ts`)) continue;
    for (const file of [`${base}.js`, mapFile, `${base}.d.ts`]) {
      if (!ignoredFiles.has(file)) continue;
      if (file === `${base}.js` && !stillCompiled(file, mapFile)) {
        console.warn(
          `${file} looks written by hand since ${base}.ts went: "git add -f" it, or delete it`,
        );
        continue;
      }
      Fs.rmSync(Path.join(root, file), { force: true });
      removed += 1;
    }
  }

  // The injected scripts are compiled without source maps (their .js text is injected into pages), so there the
  // proof is an ignored x.d.ts beside an ignored x.js: a .js you write yourself has no ignored .d.ts (#369).
  for (const declarations of ignoredFiles) {
    if (Path.posix.dirname(declarations) !== injectedScripts || !declarations.endsWith('.d.ts'))
      continue;
    const base = declarations.slice(0, -'.d.ts'.length);
    if (Fs.existsSync(Path.join(root, `${base}.ts`)) || !ignoredFiles.has(`${base}.js`)) continue;
    for (const file of [`${base}.js`, declarations]) {
      Fs.rmSync(Path.join(root, file), { force: true });
      removed += 1;
    }
  }
  if (removed) console.log(`Removed ${removed} compiled files whose .ts is gone`);
}

module.exports = { removeStaleOutput };

if (require.main === module) removeStaleOutput(Path.resolve(__dirname, '..'));

// Run by `pnpm run tsc` before compiling: TypeScript compiles in place (#59), so deleting or renaming x.ts leaves
// its x.js, x.d.ts and x.js.map behind, and Jest would still run a stale x.test.js. This deletes such leftovers.
//
// Only what the compiler provably wrote goes: an ignored x.js.map whose sources name x.ts, with the x.js and
// x.d.ts beside it, when x.ts is gone. A .js you wrote yourself (ignored until you "git add -f" it) has no such
// map, so it stays. Tracked files are never touched.
const { execFileSync } = require('child_process');
const Fs = require('fs');
const Path = require('path');

const root = Path.resolve(__dirname, '..');

const ignored = execFileSync(
  'git',
  ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory', '--no-empty-directory'],
  { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
)
  .split('\0')
  .filter(Boolean);
const ignoredFiles = new Set(ignored.filter(x => !x.endsWith('/')));

function compiledFrom(mapFile, tsName) {
  try {
    const { sources } = JSON.parse(Fs.readFileSync(Path.join(root, mapFile), 'utf8'));
    return Array.isArray(sources) && sources.some(x => Path.basename(x) === tsName);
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
  for (const file of [mapFile, `${base}.js`, `${base}.d.ts`]) {
    if (!ignoredFiles.has(file)) continue;
    Fs.rmSync(Path.join(root, file), { force: true });
    removed += 1;
  }
}
// eslint-disable-next-line no-console
if (removed) console.log(`Removed ${removed} compiled files whose .ts is gone`);

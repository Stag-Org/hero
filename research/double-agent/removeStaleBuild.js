// Removes compiled files from build/ whose source file is gone (#232). An incremental build (tsc -b -i) never
// deletes them, so a renamed or deleted module would keep running from build/.
const Fs = require('fs');
const Path = require('path');

const compiledSuffixes = ['.d.ts.map', '.js.map', '.d.ts', '.js'];
const sourceExtensions = ['.ts', '.tsx', '.js', '.mjs', '.cjs'];

function removeStaleBuild(sourceDir, buildDir = Path.join(sourceDir, 'build')) {
  const removed = [];
  if (!Fs.existsSync(buildDir)) return removed;

  const walk = relativeDir => {
    for (const entry of Fs.readdirSync(Path.join(buildDir, relativeDir), { withFileTypes: true })) {
      const relativePath = Path.join(relativeDir, entry.name);
      if (entry.isDirectory()) {
        // installed packages, not compiled output
        if (entry.name === 'node_modules') continue;
        if (
          relativeDir === Path.join('analyze', 'plugins') &&
          !Fs.existsSync(Path.join(sourceDir, relativePath))
        ) {
          // The loader enumerates directories. Package metadata and nested
          // outputs alone still make an obsolete package discoverable.
          Fs.rmSync(Path.join(buildDir, relativePath), { recursive: true });
          removed.push(relativePath);
          continue;
        }
        walk(relativePath);
        continue;
      }
      const suffix = compiledSuffixes.find(x => entry.name.endsWith(x));
      if (!suffix) continue;
      const base = relativePath.slice(0, -suffix.length);
      const hasSource = sourceExtensions.some(ext =>
        Fs.existsSync(Path.join(sourceDir, base + ext)),
      );
      // a .js file copied as is (public scripts) is its own source
      if (hasSource || Fs.existsSync(Path.join(sourceDir, relativePath))) continue;
      Fs.rmSync(Path.join(buildDir, relativePath));
      removed.push(relativePath);
    }
  };
  walk('');
  return removed;
}

module.exports = removeStaleBuild;

if (require.main === module) {
  const removed = removeStaleBuild(__dirname);
  // eslint-disable-next-line no-console
  if (removed.length) console.log(`Removed ${removed.length} stale files from build/`);
}

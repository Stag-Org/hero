#!/usr/bin/env node

// Fails when a workspace package imports a package its package.json doesn't declare (#59). The install is
// isolated, so such an import works only by accident, if at all. ESLint's import/no-extraneous-dependencies
// misses type-only imports and the folders Biome does not lint; this checks every workspace, and the files no
// workspace owns against the root package.json. Run from the project root. Not a bin of the package.
const { undeclaredDependencies } = require('../undeclaredDependencies');

const declarations = process.argv.includes('--declarations');
const root = declarations ? require('node:path').resolve('build-dist') : process.cwd();
if (declarations) require('node:fs').accessSync(require('node:path').join(root, 'package.json'));
const result = undeclaredDependencies(root, { declarations });
const lines = [];
for (const [dir, names] of Object.entries(result)) {
  for (const [name, files] of Object.entries(names)) {
    const problem = name.startsWith('@types/')
      ? `needs ${name}: it imports that package, which has no types of its own,`
      : `imports ${name} without declaring it`;
    lines.push(`${dir}/package.json: ${problem} (${files.join(', ')})`);
  }
}
if (lines.length) {
  console.error(
    `${lines.join('\n')}\n\nDeclare each in dependencies. Only source dependencies for tests and scripts may use devDependencies.`,
  );
  process.exitCode = 1;
} else {
  console.log('Every workspace package declares what it imports');
}

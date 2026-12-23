#!/usr/bin/env node

// Fails when a workspace package imports a package its package.json doesn't declare (#59). The install is
// isolated, so such an import works only by accident, if at all. ESLint's import/no-extraneous-dependencies
// misses type-only imports and the folders .eslintignore leaves out; this checks every workspace. Run from the
// project root. Not a bin of the package.
const { undeclaredDependencies } = require('../undeclaredDependencies');

const result = undeclaredDependencies(process.cwd());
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
  // eslint-disable-next-line no-console
  console.error(
    `${lines.join('\n')}\n\nDeclare each in dependencies, or devDependencies if only tests and scripts use it.`,
  );
  process.exitCode = 1;
} else {
  console.log('Every workspace package declares what it imports'); // eslint-disable-line no-console
}

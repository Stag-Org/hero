const Fs = require('fs');
const Path = require('path');
const { builtinModules } = require('module');
const ts = require('typescript');
const { readWorkspaceGlobs } = require('./workspaces');

const builtins = new Set(builtinModules);
const skippedFolders = new Set([
  'node_modules',
  'build',
  'build-dist',
  'dist',
  '.git',
  'data',
  'probe-data',
]);

/** The folders of the workspace packages of the project in `rootDir`. */
function workspacePackageDirs(rootDir) {
  const dirs = [];
  for (const glob of readWorkspaceGlobs(rootDir)) {
    if (glob.startsWith('../') || glob.includes('/build')) continue;
    if (glob.endsWith('/*')) {
      const base = Path.join(rootDir, glob.slice(0, -2));
      for (const sub of Fs.readdirSync(base).sort()) {
        if (Fs.existsSync(Path.join(base, sub, 'package.json'))) dirs.push(Path.join(base, sub));
      }
    } else if (Fs.existsSync(Path.join(rootDir, glob, 'package.json'))) {
      dirs.push(Path.join(rootDir, glob));
    }
  }
  return dirs;
}

function sourceFiles(dir, packageDirs, out = []) {
  for (const entry of Fs.readdirSync(dir, { withFileTypes: true })) {
    if (skippedFolders.has(entry.name)) continue;
    const path = Path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // a nested workspace package is checked on its own
      if (!packageDirs.has(path)) sourceFiles(path, packageDirs, out);
    } else if (/\.(ts|tsx|js|cjs|mjs)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(path);
    }
  }
  return out;
}

/** The package a module specifier names ("@scope/name/lib/x" is "@scope/name"), or undefined for a path or builtin. */
function packageName(specifier) {
  if (/^[./]/.test(specifier) || specifier.startsWith('node:')) return undefined;
  const parts = specifier.split('/');
  const name = specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
  return builtins.has(name) ? undefined : name;
}

/** "@scope/name" is typed by "@types/scope__name", "name" by "@types/name". */
function typesPackageName(name) {
  return `@types/${name.startsWith('@') ? name.slice(1).replace('/', '__') : name}`;
}

/**
 * For each workspace package of the project in `rootDir`, the packages its files import (import, export from,
 * require and import() with a string literal) that its package.json doesn't declare. A package typed only by a
 * declared @types package counts as declared, and so does one listed in package.json's "optionalImports". Returns { [packageDir]: { [name]: [files] } }, relative to rootDir.
 */
function undeclaredDependencies(rootDir) {
  const dirs = workspacePackageDirs(rootDir);
  const packageDirs = new Set(dirs);
  const result = {};
  for (const dir of dirs) {
    const pkg = JSON.parse(Fs.readFileSync(Path.join(dir, 'package.json'), 'utf8'));
    const declared = new Set(
      ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].flatMap(key =>
        Object.keys(pkg[key] ?? {}),
      ),
    );
    // packages a tool loads only when someone has installed them by hand, listed on purpose
    for (const name of pkg.optionalImports ?? []) declared.add(name);
    const missing = {};
    for (const file of sourceFiles(dir, packageDirs)) {
      const { importedFiles } = ts.preProcessFile(Fs.readFileSync(file, 'utf8'), true, true);
      for (const { fileName } of importedFiles) {
        const name = packageName(fileName);
        if (!name || declared.has(name) || declared.has(typesPackageName(name))) continue;
        (missing[name] ??= new Set()).add(Path.relative(dir, file).split(Path.sep).join('/'));
      }
    }
    const names = Object.keys(missing).sort();
    if (names.length) {
      const key = Path.relative(rootDir, dir).split(Path.sep).join('/');
      result[key] = Object.fromEntries(names.map(name => [name, [...missing[name]].sort()]));
    }
  }
  return result;
}

module.exports = { undeclaredDependencies, packageName };

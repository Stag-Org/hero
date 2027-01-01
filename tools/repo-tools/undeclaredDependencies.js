const Fs = require('fs');
const Path = require('path');
const { builtinModules } = require('module');
// the TypeScript 5/6 compiler API (preProcessFile), which TypeScript 7 does not have (#340)
const ts = require('typescript6');
const { readWorkspaceGlobs } = require('./workspaces');

const builtins = new Set(builtinModules);
// output and installs. A data folder can hold code (real-user-agents/data/index.ts), so it is read: only code
// files are, so its JSON costs nothing.
const skippedFolders = new Set([
  'node_modules',
  'build',
  'build-dist',
  'dist',
  '.git',
  'probe-data',
]);
// root folders that are checked against no package.json: docker/'s files run inside the image, which installs
// what they load itself (docker/install-hero.sh)
const skippedRootFolders = new Set(['docker']);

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

/**
 * The code files of the package in `dir`. For the root (`rootDir` given), the files no workspace package owns: it
 * stops at every folder with a package.json of its own, a workspace package or another project (research/,
 * tools/repo-tools), each checked on its own or not at all.
 */
function sourceFiles(dir, packageDirs, rootDir, declarations, out = []) {
  for (const entry of Fs.readdirSync(dir, { withFileTypes: true })) {
    if (skippedFolders.has(entry.name)) continue;
    const path = Path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (dir === rootDir && skippedRootFolders.has(entry.name)) continue;
      // a nested workspace package is checked on its own
      if (packageDirs.has(path)) continue;
      if (rootDir && Fs.existsSync(Path.join(path, 'package.json'))) continue;
      sourceFiles(path, packageDirs, rootDir, declarations, out);
    } else if (
      declarations
        ? /\.d\.[cm]?ts$/.test(entry.name)
        : /\.(ts|tsx|js|cjs|mjs)$/.test(entry.name) && !entry.name.endsWith('.d.ts')
    ) {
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

/** Whether the copy of `name` installed for the package in `dir` ships its own types; undefined if not installed. */
function shipsTypes(dir, name) {
  const pkgPath = Path.join(dir, 'node_modules', name, 'package.json');
  if (!Fs.existsSync(pkgPath)) return undefined;
  const pkg = JSON.parse(Fs.readFileSync(pkgPath, 'utf8'));
  if (pkg.types || pkg.typings || JSON.stringify(pkg.exports ?? {}).includes('"types"'))
    return true;
  return Fs.existsSync(Path.join(dir, 'node_modules', name, 'index.d.ts'));
}

// Only transpile when a declared @types package might mask a missing runtime dependency.
// The repository also uses ordinary imports for erased types.
function runtimeImports(file, source) {
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2021,
      module: ts.ModuleKind.CommonJS,
      experimentalDecorators: true,
    },
  });
  return new Set(
    ts.preProcessFile(outputText, true, true).importedFiles.map(item => packageName(item.fileName)),
  );
}

/**
 * For each workspace package of the project in `rootDir`, and for the root itself (the files no workspace package
 * owns, against the root package.json, keyed "."), the packages its files import (import, export from,
 * require and import() with a string literal) that its package.json doesn't declare. A declared @types package only covers erased
 * imports. Distribution checks read the emitted declarations and exclude development dependencies.
 *
 * A TypeScript file that imports an installed package without types of its own also needs that package's @types
 * package, when another workspace package declares it (so it exists): without it the import is silently `any`.
 *
 * Returns { [packageDir]: { [name]: [files] } }, relative to rootDir.
 */
function undeclaredDependencies(rootDir, { declarations = false } = {}) {
  const dirs = workspacePackageDirs(rootDir);
  const packageDirs = new Set(dirs);
  // the root, when it has a manifest (a project of one package has no workspaces)
  const checked =
    !declarations && Fs.existsSync(Path.join(rootDir, 'package.json')) ? [rootDir, ...dirs] : dirs;
  const typesInRepo = new Set();
  for (const dir of checked) {
    const pkg = JSON.parse(Fs.readFileSync(Path.join(dir, 'package.json'), 'utf8'));
    for (const key of ['dependencies', 'devDependencies']) {
      for (const name of Object.keys(pkg[key] ?? {}))
        if (name.startsWith('@types/')) typesInRepo.add(name);
    }
  }
  const result = {};
  for (const dir of checked) {
    const pkg = JSON.parse(Fs.readFileSync(Path.join(dir, 'package.json'), 'utf8'));
    if (declarations && pkg.private) continue;
    const fields = ['dependencies', 'peerDependencies', 'optionalDependencies'];
    if (!declarations) fields.push('devDependencies');
    const declared = new Set(fields.flatMap(key => Object.keys(pkg[key] ?? {})));
    // packages a tool loads only when someone has installed them by hand, listed on purpose
    if (!declarations) for (const name of pkg.optionalImports ?? []) declared.add(name);
    const missing = {};
    for (const file of sourceFiles(
      dir,
      packageDirs,
      dir === rootDir ? rootDir : undefined,
      declarations,
    )) {
      const source = Fs.readFileSync(file, 'utf8');
      const { importedFiles } = ts.preProcessFile(source, true, true);
      let runtime;
      for (const { fileName } of importedFiles) {
        const name = packageName(fileName);
        if (!name || (declarations && name === pkg.name)) continue;
        const typesName = typesPackageName(name);
        let needed;
        if (!declared.has(name)) {
          if (!declared.has(typesName)) needed = name;
          else if (!declarations) {
            if (!/\.tsx?$/.test(file)) needed = name;
            else {
              runtime ??= runtimeImports(file, source);
              if (runtime.has(name)) needed = name;
            }
          }
        } else if (
          !declarations &&
          /\.tsx?$/.test(file) &&
          !declared.has(typesName) &&
          typesInRepo.has(typesName) &&
          shipsTypes(dir, name) === false
        ) {
          needed = typesName;
        }
        if (needed)
          (missing[needed] ??= new Set()).add(Path.relative(dir, file).split(Path.sep).join('/'));
      }
    }
    const names = Object.keys(missing).sort();
    if (names.length) {
      const key = Path.relative(rootDir, dir).split(Path.sep).join('/') || '.';
      result[key] = Object.fromEntries(names.map(name => [name, [...missing[name]].sort()]));
    }
  }
  return result;
}

module.exports = { undeclaredDependencies, packageName };

const Fs = require('fs');
const Path = require('path');

const dependencyKeys = ['dependencies', 'devDependencies', 'optionalDependencies'];

const unquote = value => value.replace(/^(['"])(.*)\1$/, '$2');

/**
 * A pnpm lockfile with each importer's dependencies narrowed to those its package.json declares.
 * `packageJsonFor(importerPath)` returns that package.json, or undefined to leave the importer as it is.
 * Nothing is added: a package.json that asks for a dependency the lockfile doesn't pin still fails a frozen
 * install, which is the point.
 */
function narrowImporters(lockfile, packageJsonFor) {
  const out = [];
  let inImporters = false;
  let declared; // the importer's package.json, if it is narrowed
  let section; // { name, header, lines } of the dependency section being read
  let dropping = false;

  const flush = () => {
    if (section?.lines.length) out.push(section.header, ...section.lines);
    section = undefined;
    dropping = false;
  };

  for (const line of lockfile.split('\n')) {
    const isBlank = line.trim() === '';
    const indent = line.length - line.trimStart().length;
    if (section && (isBlank || indent <= 4)) flush();
    if (!isBlank && indent === 0) inImporters = line.trimEnd() === 'importers:';

    if (inImporters && !isBlank) {
      if (indent === 2) {
        declared = packageJsonFor(unquote(line.trim().replace(/:$/, '')));
      } else if (indent === 4 && declared) {
        const name = line.trim().match(/^(\w+):$/)?.[1];
        if (dependencyKeys.includes(name)) {
          section = { name, header: line, lines: [] };
          continue;
        }
      } else if (section) {
        if (indent === 6) {
          const dependency = unquote(line.trim().replace(/:$/, ''));
          dropping = !Object.hasOwn(declared[section.name] ?? {}, dependency);
        }
        if (!dropping) section.lines.push(line);
        continue;
      }
    }
    out.push(line);
  }
  flush();
  return out.join('\n');
}

/**
 * The build folder gets a copy of the repository's lockfile, but its package.json files leave out what only the
 * repository needs (the root keeps vitest and cross-env of its tooling). Narrowing the copy's importers to them
 * lets the build install with --frozen-lockfile, so it installs exactly what the lockfile pins (#251).
 */
function writeBuildLockfile(buildDir) {
  const lockfilePath = Path.join(buildDir, 'pnpm-lock.yaml');
  if (!Fs.existsSync(lockfilePath)) return;
  const packageJsonFor = importer => {
    const path = Path.join(buildDir, importer, 'package.json');
    if (!Fs.existsSync(path)) return undefined;
    return JSON.parse(Fs.readFileSync(path, 'utf8'));
  };
  const lockfile = Fs.readFileSync(lockfilePath, 'utf8');
  Fs.writeFileSync(lockfilePath, narrowImporters(lockfile, packageJsonFor));
}

module.exports = { narrowImporters, writeBuildLockfile };

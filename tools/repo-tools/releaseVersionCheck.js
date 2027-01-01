const Fs = require('fs');
const Path = require('path');
const { readWorkspaceGlobs } = require('./workspaces');

// Packages with their own version, published by their own workflow ("Publish repo-tools")
const ownVersionDirs = ['tools/repo-tools'];
const dependencyFields = ['dependencies', 'optionalDependencies', 'peerDependencies'];

/**
 * The workspace packages a release publishes: those whose manifest in build-dist is not private. That
 * manifest is package.json with package.dist.json's fields on top (transformPackageJsons.js), so
 * commons and net, private in package.json, are published. Leaves out the root and ownVersionDirs.
 */
function readPublishedPackages(rootDir) {
  const packages = [];
  for (const dir of listWorkspaceDirs(rootDir)) {
    if (ownVersionDirs.includes(dir)) continue;
    const source = readJson(rootDir, dir, 'package.json');
    const overrides = readJson(rootDir, dir, 'package.dist.json') ?? {};
    const manifest = { ...source, ...overrides };
    if (manifest.private) continue;
    // the file each field comes from, for the error messages
    const fileOf = field => `${dir}/${field in overrides ? 'package.dist.json' : 'package.json'}`;
    packages.push({ dir, manifest, fileOf });
  }
  return packages;
}

/**
 * Every way the published packages differ from `version`: a package with another version, or one
 * that depends on another published package at another version.
 */
function checkReleaseVersions(rootDir, version, builtDir) {
  const packages = readPublishedPackages(rootDir);
  if (!packages.length) throw new Error(`No published packages found in ${rootDir}`);

  if (builtDir) {
    for (const item of packages) {
      const manifest = readJson(builtDir, item.dir, 'package.json');
      if (!manifest || manifest.private || manifest.name !== item.manifest.name)
        throw new Error('Missing or mismatched built package ' + item.dir);
      item.manifest = manifest;
      item.fileOf = () => item.dir + '/package.json';
    }
  }
  const names = new Set(packages.map(x => x.manifest.name));
  const mismatches = [];
  for (const { dir, manifest, fileOf } of packages) {
    const name = manifest.name ?? dir;
    if (manifest.version !== version) {
      mismatches.push({
        file: fileOf('version'),
        message: `${name} is ${manifest.version ?? 'unversioned'}, not ${version}`,
      });
    }
    for (const field of dependencyFields) {
      for (const [dependency, range] of Object.entries(manifest[field] ?? {})) {
        if (!names.has(dependency) || range === version) continue;
        mismatches.push({
          file: fileOf(field),
          message: `${name} has ${dependency} ${range} in ${field}, not ${version}`,
        });
      }
    }
  }
  return { packages, mismatches };
}

// HELPERS /////////////////////////////////////////////////////////////////////////////////////////////////////////////

/** The folders of the workspace packages, relative to rootDir. Fails on a glob it can't expand. */
function listWorkspaceDirs(rootDir) {
  const dirs = [];
  for (const glob of readWorkspaceGlobs(rootDir)) {
    // folders, or a folder's subfolders ("plugins/*"): what pnpm-workspace.yaml uses
    if (!/^[\w@-][\w@.-]*(\/[\w@-][\w@.-]*)*(\/\*)?$/.test(glob)) {
      throw new Error(`Can't expand the workspace glob "${glob}": list folders, or "folder/*"`);
    }
    let candidates = [glob];
    if (glob.endsWith('/*')) {
      const parent = glob.slice(0, -2);
      candidates = Fs.readdirSync(Path.join(rootDir, parent), { withFileTypes: true })
        .filter(x => x.isDirectory() && x.name !== 'node_modules')
        .map(x => `${parent}/${x.name}`)
        .sort();
    }
    for (const dir of candidates) {
      if (Fs.existsSync(Path.join(rootDir, dir, 'package.json'))) dirs.push(dir);
    }
  }
  return dirs;
}

function readJson(rootDir, dir, file) {
  const path = Path.join(rootDir, dir, file);
  if (!Fs.existsSync(path)) return undefined;
  return JSON.parse(Fs.readFileSync(path, 'utf8'));
}

module.exports = { checkReleaseVersions, readPublishedPackages };

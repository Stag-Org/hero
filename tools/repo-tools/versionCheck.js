#!/usr/bin/env node

const Fs = require('fs');
const Path = require('path');
const { readWorkspaceGlobs } = require('./workspaces');

const baseDir = process.cwd();
const shouldFix = process.argv[2] === 'fix';
const pkgPaths = new Set();

recursivelyFindPackageFiles(Path.resolve(baseDir, 'package.json'));

const pkgVersionByName = {};
let mismatches = 0;
for (const pkgPath of Array.from(pkgPaths)) {
  const pkg = require(pkgPath);
  pkgVersionByName[pkg.name] = pkg.version;
  if (!pkg.version) {
    console.log(`MISSING version ${pkg.name}`);
  }
}

console.log('Checking Workspace Dependencies match these versions', pkgVersionByName);

for (const pkgPath of Array.from(pkgPaths)) {
  const pkg = require(pkgPath);
  checkDependencies('dependency', pkg?.dependencies, pkgPath);
  checkDependencies('devDependency', pkg?.devDependencies, pkgPath);
  checkDependencies('peerDependencies', pkg?.peerDependencies, pkgPath);
  checkDependencies('optionalDependencies', pkg?.optionalDependencies, pkgPath);
  // a check leaves the manifests as they are; only "fix" rewrites them (#248)
  if (shouldFix) Fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
}

for (const sourcePkgPath of Array.from(pkgPaths)) {
  for (const overrides of ['package.build.json', 'package.dist.json']) {
    const pkgPath = sourcePkgPath.replace('package.json', overrides);
    if (!Fs.existsSync(pkgPath)) continue;
    const pkg = require(pkgPath);
    checkDependencies('dependency', pkg?.dependencies, pkgPath);
    checkDependencies('devDependency', pkg?.devDependencies, pkgPath);
    checkDependencies('peerDependencies', pkg?.peerDependencies, pkgPath);
    checkDependencies('optionalDependencies', pkg?.optionalDependencies, pkgPath);
    if (shouldFix) Fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
  }
}

// a check with mismatches fails (#248)
if (mismatches && !shouldFix) {
  console.log(
    `${mismatches} mismatched workspace dependency versions (run with "fix" to update them)`,
  );
  process.exitCode = 1;
}

// HELPERS /////////////////////////////////////////////////////////////////////////////////////////////////////////////

function checkDependencies(type, dependencies, pkgPath) {
  for (const [name, version] of Object.entries(dependencies || {})) {
    const versionToBe = pkgVersionByName[name];
    if (versionToBe && versionToBe !== version) {
      if (shouldFix) {
        dependencies[name] = versionToBe;
        console.log(`UPGRADED ${name} from ${version} to ${versionToBe}: ${pkgPath}`);
      } else {
        mismatches += 1;
        console.log(
          `MISMATCHED dependency version for ${name} (${version} should be ${versionToBe}): ${pkgPath}`,
        );
      }
    }
  }
}

function recursivelyFindPackageFiles(pkgPath) {
  if (!Fs.existsSync(pkgPath)) return;
  const pkgDir = Path.dirname(pkgPath);
  if (pkgDir.startsWith('build')) return;

  const workspaces = readWorkspaceGlobs(pkgDir).map(x => x.replace('/build', ''));
  for (const workspace of workspaces) {
    if (workspace.includes('/*')) {
      const workspaceDir = workspace.replace('/*', '');
      const subWorkspaces = Fs.readdirSync(Path.resolve(pkgDir, workspaceDir));
      for (const subWorkspace of subWorkspaces) {
        if (subWorkspace.startsWith('build')) continue;
        const newPkgPath = Path.resolve(pkgDir, workspaceDir, subWorkspace, 'package.json');
        if (Fs.existsSync(newPkgPath)) {
          recursivelyFindPackageFiles(newPkgPath);
          pkgPaths.add(newPkgPath);
        }
      }
    } else {
      const newPkgPath = Path.resolve(pkgDir, workspace, 'package.json');
      if (Fs.existsSync(newPkgPath)) {
        recursivelyFindPackageFiles(newPkgPath);
        pkgPaths.add(newPkgPath);
      }
    }
  }
}

const Fs = require('fs');
const Path = require('path');
const { readWorkspaceGlobs } = require('./workspaces');

/** The workspace packages of the pnpm workspace at `root` whose tests to run, as paths relative to it. */
function testDirectories(root) {
  const dirs = [];
  for (const packageGlob of readWorkspaceGlobs(root)) {
    if (packageGlob.startsWith('../')) continue;
    if (!packageGlob.endsWith('/*')) {
      dirs.push(packageGlob);
      continue;
    }
    const parent = packageGlob.slice(0, -2);
    for (const subdir of Fs.readdirSync(Path.resolve(root, parent))) {
      if (subdir === 'node_modules') continue;
      const dir = Path.resolve(root, parent, subdir);
      if (!Fs.statSync(dir).isDirectory() || !Fs.existsSync(Path.join(dir, 'package.json')))
        continue;
      dirs.push(`${parent}/${subdir}`);
    }
  }
  return dirs;
}

module.exports = { testDirectories };

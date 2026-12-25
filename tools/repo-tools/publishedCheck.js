const Fs = require('fs');
const Path = require('path');

function listFiles(dir, prefix = '') {
  const files = [];
  for (const entry of Fs.readdirSync(Path.join(dir, prefix), { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...listFiles(dir, relative));
    else files.push(relative);
  }
  return files.sort();
}

function sameContents(file, a, b) {
  if (file === 'package.json') {
    // the registry's copy can differ in whitespace only
    return JSON.stringify(JSON.parse(a)) === JSON.stringify(JSON.parse(b));
  }
  return a === b;
}

/**
 * The differences between two unpacked package folders (`npm pack` output, extracted): files only one has, and
 * files whose contents differ. Empty when they are the same package.
 */
function packageDifferences(publishedDir, localDir) {
  const published = listFiles(publishedDir);
  const local = listFiles(localDir);
  const differences = [];
  for (const file of published) {
    if (!local.includes(file)) differences.push(`${file}: only in the published package`);
  }
  for (const file of local) {
    if (!published.includes(file)) {
      differences.push(`${file}: only in this folder`);
      continue;
    }
    const a = Fs.readFileSync(Path.join(publishedDir, file), 'utf8');
    const b = Fs.readFileSync(Path.join(localDir, file), 'utf8');
    if (!sameContents(file, a, b)) differences.push(`${file}: differs from the published package`);
  }
  return differences;
}

module.exports = { packageDifferences };

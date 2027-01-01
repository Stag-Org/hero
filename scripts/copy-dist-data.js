// copy:dist can run again without clearing build-dist. Replace only its data tree,
// staging the complete copy first so a missing source leaves the last good build intact.
const Fs = require('node:fs');
const Path = require('node:path');

const parent = Path.resolve('build-dist/plugins/default-browser-emulator');
const dest = Path.join(parent, 'data');
Fs.mkdirSync(parent, { recursive: true });
const stage = Fs.mkdtempSync(Path.join(parent, '.copy-'));
const next = Path.join(stage, 'new');
const previous = Path.join(stage, 'old');
try {
  const source = Path.resolve('emulator-data');
  if (!Fs.statSync(source).isDirectory()) throw new Error('Expected emulator-data directory');
  Fs.cpSync(source, next, { recursive: true, verbatimSymlinks: true });
  const replace = Fs.existsSync(dest);
  if (replace) Fs.renameSync(dest, previous);
  try {
    Fs.renameSync(next, dest);
  } catch (error) {
    if (replace) Fs.renameSync(previous, dest);
    throw error;
  }
  if (replace) Fs.rmSync(previous, { recursive: true });
} finally {
  // Retain the backup if a rollback itself failed.
  if (!Fs.existsSync(previous)) Fs.rmSync(stage, { recursive: true, force: true });
}

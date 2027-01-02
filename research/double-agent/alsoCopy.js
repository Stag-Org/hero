const Fs = require('node:fs');
const Path = require('node:path');

function copyExtras(root = __dirname) {
  const destination = Path.join(root, 'build');
  Fs.mkdirSync(destination, { recursive: true });
  const environment = name => name === '.env' || name.startsWith('.env.');
  const inputs = new Set(
    Fs.readdirSync(root, { withFileTypes: true })
      .filter(entry => entry.isFile() && environment(entry.name))
      .map(entry => entry.name),
  );
  for (const entry of Fs.readdirSync(destination, { withFileTypes: true })) {
    if (entry.isFile() && environment(entry.name) && !inputs.has(entry.name)) {
      Fs.unlinkSync(Path.join(destination, entry.name));
    }
  }
  for (const name of inputs) Fs.copyFileSync(Path.join(root, name), Path.join(destination, name));
  const certs = Path.join(root, 'collect', 'certs');
  if (Fs.existsSync(certs))
    Fs.cpSync(certs, Path.join(destination, 'collect', 'certs'), { recursive: true });
}

module.exports = copyExtras;
if (require.main === module) copyExtras();

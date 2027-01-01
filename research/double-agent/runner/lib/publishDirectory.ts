import { promises as Fs } from 'fs';
import * as Path from 'path';

// Both callers publish a complete generated collection. Keep the previous
// collection intact until the replacement has been written successfully.
export default async function publishDirectory(
  target: string,
  generated: RegExp,
  populate: (dir: string) => Promise<void>,
): Promise<void> {
  const output = Path.resolve(target);
  const parent = Path.dirname(output);
  if (!target || output === parent || output === process.cwd())
    throw new Error('Expected a dedicated output directory');
  await Fs.mkdir(parent, { recursive: true });
  const staging = await Fs.mkdtemp(Path.join(parent, '.collection-'));
  const next = Path.join(staging, 'next');
  const previous = Path.join(staging, 'previous');
  let preserve = false;
  try {
    await Fs.mkdir(next);
    await populate(next);
    if (!(await Fs.readdir(next)).length)
      throw new Error('Refusing to publish an empty collection');
    const current = await Fs.lstat(output).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (current) {
      if (!current.isDirectory()) throw new Error('Expected a directory for collection output');
      for (const entry of await Fs.readdir(output, { withFileTypes: true })) {
        if (!entry.isDirectory() || !generated.test(entry.name)) {
          throw new Error(`Unexpected entry in collection output: ${entry.name}`);
        }
      }
      await Fs.rename(output, previous);
      preserve = true;
    }
    try {
      await Fs.rename(next, output);
    } catch (error) {
      if (current) await Fs.rename(previous, output);
      preserve = false;
      throw error;
    }
    preserve = false;
  } finally {
    if (!preserve) await Fs.rm(staging, { recursive: true, force: true });
  }
}

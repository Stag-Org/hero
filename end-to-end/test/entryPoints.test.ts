import { execFileSync } from 'child_process';
import * as Fs from 'fs';
import * as Path from 'path';

// the packages with their own CommonJS and ESM entry files (#246, #256), and their package.json exports (#255)
const packages = ['core', 'client', 'playground', 'agent/main'];

const runtimeExports = (module: any): string[] =>
  Object.keys(module)
    .filter(x => x !== 'default' && x !== '__esModule' && module[x] !== undefined)
    .sort();

describe.each(packages)('%s entry points', folder => {
  const dir = Path.resolve(__dirname, '../..', folder);
  const expected = runtimeExports(require(Path.join(dir, 'index.js')));

  it('index.mjs exports everything index.js does', () => {
    const mjs = Path.join(dir, 'index.mjs');
    if (!Fs.existsSync(mjs)) return;
    const output = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const m = await import(${JSON.stringify(`file://${mjs}`)});
         console.log(JSON.stringify(Object.keys(m).filter(x => x !== 'default' && m[x] !== undefined)));`,
      ],
      { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'test' } },
    );
    const esm = JSON.parse(output.trim().split('\n').pop()!);
    expect(expected.filter(x => !esm.includes(x))).toEqual([]);
  });

  it('index.cjs loads and exports everything index.js does', () => {
    const cjs = Path.join(dir, 'index.cjs');
    if (!Fs.existsSync(cjs)) return;
    // eslint-disable-next-line import/no-dynamic-require
    const loaded = require(cjs);
    expect(expected.filter(x => loaded[x] === undefined)).toEqual([]);
  });

  it('every path in package.json exports exists', () => {
    const { exports } = JSON.parse(Fs.readFileSync(Path.join(dir, 'package.json'), 'utf8'));
    const missing: string[] = [];
    for (const [subpath, target] of Object.entries<any>(exports ?? {})) {
      const files: string[] = typeof target === 'string' ? [target] : Object.values(target);
      for (const file of files) {
        // a pattern needs its folder; for .d.ts and .js the TypeScript source is what the build makes them from
        const path = Path.join(dir, file.includes('*') ? Path.dirname(file) : file);
        if (!Fs.existsSync(path)) missing.push(`${subpath} -> ${file}`);
      }
    }
    expect(missing).toEqual([]);
  });
});

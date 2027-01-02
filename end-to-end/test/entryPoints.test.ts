import { execFileSync } from 'child_process';
import * as Fs from 'fs';
import * as Path from 'path';
import { pathToFileURL } from 'url';

// the packages with their own CommonJS and ESM entry files (#246, #256), and their package.json exports (#255)
const moduleUrl = (file: string): string => pathToFileURL(file).href;

test('escapes special checkout path characters in ESM imports', () => {
  const path = Path.join(__dirname, 'a #b%', 'index.mjs');
  expect(moduleUrl(path)).toContain('a%20%23b%25/index.mjs');
});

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
        `const m = await import(${JSON.stringify(moduleUrl(mjs))});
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
    const loaded = require(cjs);
    expect(expected.filter(x => loaded[x] === undefined)).toEqual([]);
  });

  // These packages expose a default constructor through both conditions of exports["."].
  // Resolve by package name from its own directory so a valid but misdirected target also fails.
  if (folder !== 'agent/main') {
    it('the public import and require entries expose the compiled constructor', () => {
      const { name } = JSON.parse(Fs.readFileSync(Path.join(dir, 'package.json'), 'utf8'));
      execFileSync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `import assert from 'node:assert/strict';
         import { createRequire } from 'node:module';
         const require = createRequire(import.meta.url);
         const name = ${JSON.stringify(name)};
         const implementation = require('./index.js');
         const esm = await import(name);
         const cjs = require(name);
         assert.equal(typeof implementation.default, 'function');
         assert.equal(esm.default, implementation.default, name + ' import default');
         assert.equal(cjs, implementation.default, name + ' require default');
         for (const key of ${JSON.stringify(expected)}) {
           assert.notEqual(esm[key], undefined, name + ' import ' + key);
           assert.notEqual(cjs[key], undefined, name + ' require ' + key);
         }`,
        ],
        { cwd: dir, env: { ...process.env, NODE_ENV: 'test' }, stdio: 'pipe' },
      );
    });
  }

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

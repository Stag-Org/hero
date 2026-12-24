// pnpm run lint [--fix]: ESLint on the workspace it runs in (the repository root, or research/), as `eslint ./` was
// before TypeScript compiled in place (#59). The .js that TypeScript writes beside each tracked .ts is not a source,
// so it is ignored.
const { execFileSync } = require('child_process');
// eslint-disable-next-line import/no-extraneous-dependencies
const { ESLint } = require('eslint');

const Path = require('path');

const root = process.cwd();
const fix = process.argv.includes('--fix');

void (async () => {
  const compiled = execFileSync('git', ['ls-files', '-z', '--', '*.ts'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split('\0')
    .filter(file => file && !file.endsWith('.d.ts'))
    .map(file => `/${file.replace(/\.ts$/, '.js')}`);
  const eslint = new ESLint({
    cwd: root,
    cache: true,
    fix,
    overrideConfig: { ignorePatterns: compiled },
    // the plugins are the repository root's, also for research/
    resolvePluginsRelativeTo: Path.resolve(__dirname, '..'),
  });
  const results = await eslint.lintFiles(['./']);
  if (fix) await ESLint.outputFixes(results);
  const formatter = await eslint.loadFormatter('stylish');
  const output = await formatter.format(results);
  if (output) console.log(output); // eslint-disable-line no-console
  if (results.some(x => x.errorCount > 0)) process.exitCode = 1;
})().catch(error => {
  console.error(error); // eslint-disable-line no-console
  process.exitCode = 1;
});

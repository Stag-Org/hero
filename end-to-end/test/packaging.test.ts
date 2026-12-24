import * as Path from 'path';
// the TypeScript 5/6 compiler API, which TypeScript 7 does not have (#340)
import * as ts from 'typescript6';

// the repository root: tests run from end-to-end/test
const rootDir = Path.resolve(__dirname, '../..');

function parseConfig(configPath: string): ts.ParsedCommandLine {
  const parsed = ts.getParsedCommandLineOfConfigFile(
    Path.join(rootDir, configPath),
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: diagnostic => {
        throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
      },
    },
  );
  return parsed!;
}

function distFiles(configPath: string): string[] {
  return parseConfig(configPath).fileNames.map(x => Path.relative(rootDir, x));
}

test('published packages leave out compiled tests and the AwaitedDOM docs (#247)', () => {
  const files = [
    ...distFiles('tsconfig.dist.json'),
    ...distFiles('awaited-dom/tsconfig.dist.json'),
    ...distFiles('js-path/tsconfig.dist.json'),
  ];
  // the dist build still compiles the product
  expect(files).toContain(Path.normalize('core/index.ts'));
  expect(files.filter(x => x.split(Path.sep).includes('test'))).toEqual([]);
  expect(files.filter(x => x.endsWith('docs.json'))).toEqual([]);
});

test('every strict type check turns on noImplicitAny (#245)', () => {
  const scripts: Record<string, string> = require(Path.join(rootDir, 'package.json')).scripts;
  const configs = [...scripts['typecheck:strict'].matchAll(/tsc -p (\S+)/g)].map(x => x[1]);
  expect(configs.length).toBeGreaterThan(20);
  const withoutNoImplicitAny = configs.filter(
    config => parseConfig(config).options.noImplicitAny !== true,
  );
  expect(withoutNoImplicitAny).toEqual([]);
});

test('the published emulator finds its data where copy:dist puts it (#59)', () => {
  const scripts: Record<string, string> = require(Path.join(rootDir, 'package.json')).scripts;
  const copy = scripts['copy:dist'].match(
    /cp -r "emulator-data" "build-dist\/plugins\/default-browser-emulator\/([^"]+)"/,
  );
  expect(copy).toBeTruthy();
  // build-dist's paths.json is paths.dist.json (tools/repo-tools/adjustPaths)
  const distPaths = require(Path.join(rootDir, 'plugins/default-browser-emulator/paths.dist.json'));
  expect(Path.normalize(distPaths['emulator-data'])).toBe(Path.normalize(copy![1]));
});

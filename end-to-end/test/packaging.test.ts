import * as Path from 'path';
// eslint-disable-next-line import/no-extraneous-dependencies
import * as ts from 'typescript';

// the repository root: tests run from build/end-to-end/test
const rootDir = Path.resolve(__dirname, '../../..');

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

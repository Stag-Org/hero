import Callsite from '../lib/Callsite';
import SourceLoader from '../lib/SourceLoader';
import ISourceCodeLocation from '../interfaces/ISourceCodeLocation';

it('can lookup source code', () => {
  let callsite: ISourceCodeLocation[];
  // run code like this so we can see the true load (?? will be translated by typescript)
  function loadCallsite() {
    callsite ??= Callsite.getSourceCodeLocation();
    return callsite;
  }
  const site = loadCallsite();
  expect(SourceLoader.getSource(site[0])?.code).toBe(
    `    callsite ??= Callsite.getSourceCodeLocation();`,
  );
  expect(SourceLoader.getSource(site[1])?.code).toBe(`  const site = loadCallsite();`);
});

it('refreshes excerpts after either form of the file name is invalidated', () => {
  const path = require('node:path').resolve('sample.js');
  const url = require('node:url').pathToFileURL(path).href;
  const site = { filename: path, line: 1, column: 0 };
  SourceLoader.setFileContents(path, 'first');
  expect(SourceLoader.getSource(site)?.code).toBe('first');
  SourceLoader.setFileContents(url, 'second');
  expect(SourceLoader.getSource(site)?.code).toBe('second');
  SourceLoader.clearFileCache(url);
  expect(SourceLoader.getSource(site)).toBeNull();
});

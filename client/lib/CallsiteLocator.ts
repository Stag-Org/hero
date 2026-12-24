import ISourceCodeLocation from '@stag-org/commons/interfaces/ISourceCodeLocation';
import Callsite from '@stag-org/commons/lib/Callsite';
import * as Path from 'path';

const AwaitedDomPath = require
  .resolve('@stag-org/awaited-dom/package.json')
  .replace('package.json', '');
const HeroLibPath = require.resolve('./Hero').replace(/\/Hero\.(?:ts|js)/, '');

export default class CallsiteLocator {
  public static readonly ignoreModulePaths = ['node:internal', AwaitedDomPath, HeroLibPath];
  // an ES module's frames are file URLs, with / on Windows too
  public static readonly ignoreModulePathFragments = [
    ...new Set([`${Path.sep}node_modules`, '/node_modules']),
  ];

  constructor(readonly entrypoint: string = Callsite.getEntrypoint()) {}

  public getCurrent(): ISourceCodeLocation[] {
    const stack = Callsite.getSourceCodeLocation(module.filename);

    let stackLines: ISourceCodeLocation[] = [];
    let lastIndexOfEntrypoint = -1;
    for (const callsite of stack) {
      const { filename } = callsite;
      if (!filename) continue;

      if (CallsiteLocator.ignoreModulePaths.some(x => filename.startsWith(x))) {
        continue;
      }
      if (CallsiteLocator.ignoreModulePathFragments.some(x => filename.includes(x))) {
        continue;
      }
      if (filename.endsWith(this.entrypoint)) {
        lastIndexOfEntrypoint = stackLines.length;
      }

      stackLines.push(callsite);
    }

    if (lastIndexOfEntrypoint >= 0) stackLines = stackLines.slice(0, lastIndexOfEntrypoint + 1);

    return stackLines;
  }
}

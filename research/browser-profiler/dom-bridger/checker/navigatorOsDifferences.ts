import deepDiff from '@stag-org/unblocked-browser-profiler/lib/deepDiff';

// biome-ignore lint/correctness/noUnusedVariables: kept for its side effect or signature
function warnForNavigatorOsDifferences(browserNavigators: any, browserKey: string): void {
  const navigators = browserNavigators[browserKey];
  const firstNavigator = navigators[0].navigator;
  for (const entry of navigators.slice(1)) {
    const navigatorDiff = deepDiff(firstNavigator, entry.navigator);
    if (navigatorDiff.added.length) {
      console.log(
        'WARN: Browser navigator has added props for this OS',
        browserKey,
        entry.osKey,
        navigatorDiff.added,
      );
    }
    if (navigatorDiff.removed.length) {
      console.log(
        'WARN: Browser navigator has removed props for this OS',
        browserKey,
        entry.osKey,
        navigatorDiff.removed,
      );
    }
  }
}

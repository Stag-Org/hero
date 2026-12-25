import IDomPolyfill from '@stag-org/unblocked-specification/plugin/IDomPolyfill';
import IBridgeDefinitions from '../interfaces/IBridgeDefinitions';
import { pathIsPatternMatch } from './BridgeUtils';

/**
 * Drops the polyfill changes that only come from profiling on BrowserStack's machines (#174). Its Chrome lacks
 * `HTMLAnchorElement.prototype.hrefTranslate`, for one: without this, every polyfill made from those references
 * deleted it from Hero's pages, where every real Chrome has it.
 *
 * A polyfill entry names a parent `path` and a `propertyName`; the indicator patterns name the property itself, so
 * entries are matched on the property's full path.
 */
export default function removeBrowserstackIndicators(
  polyfill: IDomPolyfill,
  indicators: IBridgeDefinitions,
): void {
  const matches = (patterns: string[], path: string, propertyName: string): boolean => {
    const fullPath = isInternalProperty(propertyName) ? path : `${path}.${propertyName}`;
    return patterns.some(pattern => isPathOrChild(fullPath, pattern));
  };
  const added = [...indicators.added, ...indicators.extraAdded];
  const changed = [...indicators.changed, ...indicators.extraChanged];

  polyfill.add = polyfill.add.filter(x => !matches(added, x.path, x.propertyName));
  polyfill.remove = polyfill.remove.filter(
    x => !matches(indicators.removed, x.path, x.propertyName),
  );
  polyfill.modify = polyfill.modify.filter(x => !matches(changed, x.path, x.propertyName));
}

// _$value and _$invocation describe the path's own value, not a property of it
function isInternalProperty(propertyName: string): boolean {
  return propertyName === '_$value' || propertyName === '_$invocation';
}

// 'window.chrome.runtime' matches itself and 'window.chrome.runtime.id', not 'window.chrome.runtimeId'. As in
// pathIsPatternMatch, a pattern also matches inside a nested invocation's path
function isPathOrChild(path: string, pattern: string): boolean {
  if (pattern.startsWith('*')) return pathIsPatternMatch(path, pattern);
  const nestedPath = path.split('_$otherInvocation').at(1)?.split('.').slice(1).join('.');
  return [path, nestedPath].some(
    candidate =>
      candidate === pattern ||
      !!candidate?.startsWith(`${pattern}.`) ||
      !!candidate?.startsWith(`${pattern}_$`),
  );
}

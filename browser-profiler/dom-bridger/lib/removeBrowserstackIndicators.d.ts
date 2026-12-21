import IDomPolyfill from '@stag-org/unblocked-specification/plugin/IDomPolyfill';
import IBridgeDefinitions from '../interfaces/IBridgeDefinitions';
/**
 * Drops the polyfill changes that only come from profiling on BrowserStack's machines (#174). Its Chrome lacks
 * `HTMLAnchorElement.prototype.hrefTranslate`, for one: without this, every polyfill made from those references
 * deleted it from Hero's pages, where every real Chrome has it.
 *
 * A polyfill entry names a parent `path` and a `propertyName`; the indicator patterns name the property itself, so
 * entries are matched on the property's full path.
 */
export default function removeBrowserstackIndicators(polyfill: IDomPolyfill, indicators: IBridgeDefinitions): void;

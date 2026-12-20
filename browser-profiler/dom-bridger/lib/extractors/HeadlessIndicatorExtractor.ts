import BaseExtractor from './BaseExtractor';

/**
 * Chrome's new headless mode (the only one since Chrome 132) has the same objects as headed Chrome. Diffing Chrome 158
 * headed against headless on macOS (profiled-doms/local/mac-os-26--chrome-158-0--*) found only changed values: the
 * "HeadlessChrome" user agent, an 800x600 screen and window, the pixel ratio, and MIDI and clipboard permissions. Hero
 * sets those through its emulation, so no path is a headless marker any more. HTMLLinkElement.prototype.import (HTML
 * imports, removed in Chrome 73) was the last one.
 */
export default class HeadlessIndicatorExtractor extends BaseExtractor {
  public static override definitePatterns = [];

  public static override extraAddPatterns = [];
  public static override extraChangePatterns = [];

  public static override ignoredExtraPatterns = [];

  public static override regexps = [];
}

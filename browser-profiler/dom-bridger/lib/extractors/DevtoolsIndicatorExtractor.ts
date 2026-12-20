import BaseExtractor from './BaseExtractor';

/**
 * What changes when a page is driven over the DevTools protocol. On Chrome 158 (macOS, headed and headless,
 * profiled-doms/local/mac-os-26--chrome-158-0--*) DevTools adds and removes no objects; it changes only
 * navigator.webdriver, document.hasFocus(), history.length and the navigation type (the page is opened by a command,
 * not typed), and the clipboard permission. The objects the old lists named (createShadowRoot, registerElement,
 * getDestinationInsertionPoints: Shadow DOM and Custom Elements v0) left Chrome in version 80.
 * ChromeDriver still adds window.cdc_... (and BrowserStack drives Chrome with it), so that stays.
 */
export default class DevtoolsIndicatorExtractor extends BaseExtractor {
  public static override definitePatterns = [];

  public static override extraAddPatterns = ['window.cdc_adoQpoasnfa76pfcZLmcfl'];

  public static override extraChangePatterns = [
    'window.navigator.userActivation',
    'window.navigator.webdriver',
    'window.Document.prototype.hasFocus',
    'window.history.length',
    'window.navigation.activation.navigationType',
    'window.Clipboard.prototype.readText',
  ];

  public static override ignoredExtraPatterns = [];

  public static override regexps = [
    /window.navigator.userActivation.+/, // indicates user has done some activity
    /cdc_asdjflasutopfhvcZLmcfl_/,
    /window.cdc_adoQpoasnfa76pfcZLmcfl/,
    /window.navigator.webdriver.*/,
    /window.Navigator.prototype.webdriver/,
    /window.Document.prototype.hasFocus/,
    /window.history.length/,
    /window.navigation.activation.navigationType/,
    /window.Clipboard.prototype.readText/,
  ];
}

import Browser from '../lib/Browser';
test('a reported default context excludes foreign targets without becoming disposable', () => {
  const context = { reportedId: 'default' };
  const browser = Object.create(Browser.prototype);
  browser.browserContextsById = new Map([[undefined, context]]);
  expect(browser.getBrowserContext('default')).toBe(context);
  expect(browser.getBrowserContext('foreign')).toBeUndefined();
  expect(browser.getBrowserContext(undefined)).toBe(context);
});

test('an explicitly shared browser retains the existing external context routing', () => {
  const context = { reportedId: 'default' };
  const browser = Object.create(Browser.prototype);
  browser.browserContextsById = new Map([[undefined, context]]);
  browser.allowExternalDriver = true;
  expect(browser.getBrowserContext('external')).toBe(context);
});

import SeleniumRunner from '@stag-org/double-agent-stacks/lib/SeleniumRunner';
import BrowserStack from '../lib/BrowserStack';

const agent = { browser: 'chrome', browser_version: '158.0', os: 'Windows', os_version: '11' };

test('connects to BrowserStack over HTTPS and never logs the capabilities (#226)', async () => {
  const createDriver = jest
    .spyOn(SeleniumRunner, 'createDriver')
    .mockRejectedValue(new Error('no session'));
  const log = jest.spyOn(console, 'log').mockImplementation(() => null);
  try {
    expect(await BrowserStack.buildWebDriver(agent)).toBe(null);
    expect(createDriver.mock.calls[0][0]).toMatch(/^https:\/\//);
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).not.toContain('browserstack.key');
    expect(logged).not.toContain('browserstack.user');
    // what failed is still named
    expect(logged).toContain('"chrome","158.0","Windows","11"');
  } finally {
    log.mockRestore();
    createDriver.mockRestore();
  }
});

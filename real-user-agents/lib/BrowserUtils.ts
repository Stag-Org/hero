import IBrowser from '../interfaces/IBrowser';
import extractUserAgentMeta from './extractUserAgentMeta';

export function createBrowserId(browser: Pick<IBrowser, 'name' | 'version'>): string {
  const name = browser.name.toLowerCase().replace(/\s/g, '-');
  const minorVersion = name === 'edge' ? '0' : browser.version.minor;
  return `${name}-${browser.version.major}-${minorVersion}`;
}

export function createBrowserIdFromUserAgentString(userAgentString: string): string {
  const { name, version } = extractUserAgentMeta(userAgentString);
  return createBrowserId({ name, version });
}

export function browserIdFromCapability(browser: string, release: string): string {
  const [major, minor = '0'] = release.split('.');
  return createBrowserId({ name: browser, version: { major, minor } });
}

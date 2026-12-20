import { getProxyForUrl } from '../lib/getProxyForUrl';

const proxyEnvKeys = [
  'HTTPS_PROXY',
  'HTTP_PROXY',
  'ALL_PROXY',
  'NO_PROXY',
  'npm_config_https_proxy',
  'npm_config_http_proxy',
  'npm_config_proxy',
  'npm_config_no_proxy',
];
const savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of proxyEnvKeys) {
    for (const name of new Set([key.toLowerCase(), key.toUpperCase()])) {
      savedEnv[name] = process.env[name];
      delete process.env[name];
    }
  }
  process.env.HTTPS_PROXY = 'http://proxy.test:8080';
  process.env.HTTP_PROXY = 'http://proxy.test:8080';
});

afterEach(() => {
  for (const [name, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

function proxyFor(url: string, noProxy?: string): string | null {
  if (noProxy !== undefined) process.env.NO_PROXY = noProxy;
  return getProxyForUrl(url)?.href ?? null;
}

const proxy = 'http://proxy.test:8080/';

test('proxies every host when NO_PROXY is not set', () => {
  expect(proxyFor('https://github.com/x')).toBe(proxy);
  expect(proxyFor('https://localhost/x')).toBe(proxy);
});

test('sends only the hosts NO_PROXY names direct', () => {
  expect(proxyFor('https://localhost/x', 'localhost')).toBeNull();
  expect(proxyFor('https://github.com/x', 'localhost')).toBe(proxy);
  expect(proxyFor('https://notlocalhost/x', 'localhost')).toBe(proxy);
  expect(proxyFor('https://sub.localhost/x', 'localhost')).toBe(proxy);
});

test('reads NO_PROXY entries separated by commas or spaces', () => {
  const noProxy = 'localhost, internal.test 127.0.0.1,,EXAMPLE.org';
  expect(proxyFor('http://localhost/', noProxy)).toBeNull();
  expect(proxyFor('http://internal.test/', noProxy)).toBeNull();
  expect(proxyFor('http://127.0.0.1:3000/', noProxy)).toBeNull();
  expect(proxyFor('https://example.org/', noProxy)).toBeNull();
  expect(proxyFor('https://github.com/', noProxy)).toBe(proxy);
});

test('matches subdomains for a NO_PROXY entry that starts with . or *.', () => {
  for (const noProxy of ['.example.com', '*.example.com']) {
    expect(proxyFor('https://www.example.com/', noProxy)).toBeNull();
    expect(proxyFor('https://a.b.example.com/', noProxy)).toBeNull();
    expect(proxyFor('https://example.com/', noProxy)).toBe(proxy);
    expect(proxyFor('https://badexample.com/', noProxy)).toBe(proxy);
    expect(proxyFor('https://example.com.evil.test/', noProxy)).toBe(proxy);
  }
});

test('matches the port of a NO_PROXY entry that has one', () => {
  expect(proxyFor('https://example.com:8443/', 'example.com:8443')).toBeNull();
  expect(proxyFor('https://example.com/', 'example.com:8443')).toBe(proxy);
  expect(proxyFor('https://example.com/', 'example.com:443')).toBeNull();
  expect(proxyFor('http://example.com/', 'example.com:80')).toBeNull();
  expect(proxyFor('http://example.com/', 'example.com:443')).toBe(proxy);
  expect(proxyFor('https://www.example.com/', '.example.com:443')).toBeNull();
});

test('sends every host direct when NO_PROXY is *', () => {
  expect(proxyFor('https://github.com/', '*')).toBeNull();
  expect(proxyFor('http://localhost:8080/', '*')).toBeNull();
});

test('reads the lowercase and npm variables', () => {
  delete process.env.HTTPS_PROXY;
  process.env.https_proxy = 'http://lower.test:3128';
  process.env.no_proxy = 'localhost';
  expect(getProxyForUrl('https://github.com/')?.href).toBe('http://lower.test:3128/');
  expect(getProxyForUrl('https://localhost/')).toBeNull();

  process.env.npm_config_no_proxy = 'github.com';
  expect(getProxyForUrl('https://github.com/')).toBeNull();
  expect(getProxyForUrl('https://localhost/')?.href).toBe('http://lower.test:3128/');
});

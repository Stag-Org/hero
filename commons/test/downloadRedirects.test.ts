import { EventEmitter } from 'node:events';
import { httpGet } from '../lib/downloadFile';
import { getProxyForUrl } from '../lib/getProxyForUrl';

const url = 'http://downloads.example.test/files/current';
function setup() {
  for (const key of [
    'npm_config_noproxy',
    'npm_config_no_proxy',
    'no_proxy',
    'npm_config_http_proxy',
    'http_proxy',
    'npm_config_proxy',
    'all_proxy',
  ]) {
    vi.stubEnv(key, undefined);
    vi.stubEnv(key.toUpperCase(), undefined);
  }
  const requests: any[] = [];
  vi.spyOn(require('http'), 'request').mockImplementation((options: any, respond: any) => {
    const request = Object.assign(new EventEmitter(), { options, respond, end: vi.fn() });
    requests.push(request);
    return request;
  });
  return requests;
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
function redirect(location: string) {
  return { statusCode: 302, headers: { location }, resume: vi.fn() };
}
test('drains relative redirects and resolves against each hop', () => {
  const requests = setup();
  const final = vi.fn();
  httpGet(url, final);
  const first = redirect('../release/v1/');
  requests[0].respond(first);
  expect(first.resume).toHaveBeenCalledOnce();
  requests[1].respond(redirect('asset.zip'));
  expect(requests[2].options.path).toBe('/release/v1/asset.zip');
  const response = { statusCode: 200 };
  requests[2].respond(response);
  expect(final).toHaveBeenCalledWith(response);
});
test('a later request failure reaches the original caller', () => {
  const requests = setup();
  const failed = vi.fn();
  httpGet(url, vi.fn()).once('error', failed);
  requests[0].respond(redirect(url + '/next'));
  const error = new Error('connection closed');
  requests[1].emit('error', error);
  expect(failed).toHaveBeenCalledWith(error);
});
test('plain HTTP proxy credentials apply only to the proxied request', () => {
  const requests = setup();
  vi.stubEnv('npm_config_http_proxy', 'http://example:demo%21@proxy.test:8181');
  vi.stubEnv('NO_PROXY', 'direct.test');
  httpGet(url, vi.fn());
  expect(requests[0].options.headers).toMatchObject({
    'Proxy-Authorization': 'Basic ' + Buffer.from('example:demo!').toString('base64'),
    Host: 'downloads.example.test',
  });
  requests[0].respond(redirect('http://direct.test/file'));
  expect(requests[1].options.headers?.['Proxy-Authorization']).toBeUndefined();
});
test('respects npm noproxy for the requested host only', () => {
  setup();
  vi.stubEnv('npm_config_http_proxy', 'http://proxy.test:8181');
  vi.stubEnv('npm_config_noproxy', 'downloads.example.test');
  expect(getProxyForUrl(url)).toBeNull();
  expect(getProxyForUrl('http://other.test')?.hostname).toBe('proxy.test');
});

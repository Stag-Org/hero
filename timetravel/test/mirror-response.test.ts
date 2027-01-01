import { gzipSync } from 'node:zlib';
import MirrorNetwork from '../lib/MirrorNetwork';
const url = 'https://example.test/index';
const resource = { url, method: 'GET', id: 1, hasResponse: true, statusCode: 200 } as any;
const request = { requestId: '1', request: resource, resourceType: 'Script' } as any;
function network(headers: Record<string, string>, body: Buffer = Buffer.from('ok')) {
  const mirror = new MirrorNetwork({
    headersFilter: ['X-Debug', /^x-hide/, 'content-encoding'],
    loadResourceDetails: () => ({ body, headers, statusCode: 200 }),
  });
  mirror.addResource(resource);
  return mirror;
}
test('strip filtered headers while retaining the encoding needed to decompress', async () => {
  const mirror = network(
    { 'X-Debug': '1', 'X-Hide-Also': '2', 'Content-Encoding': 'gzip', 'X-Keep': '3' },
    gzipSync('body'),
  );
  const result = await mirror.mirrorNetworkRequests(request);
  expect(result.responseHeaders).toEqual([{ name: 'x-keep', value: '3' }]);
  expect(Buffer.from(result.body!, 'base64').toString()).toBe('body');
});
test('a JavaScript type does not truncate subsequent response headers', async () => {
  const mirror = network({ 'Content-Type': 'text/javascript', 'X-Keep': '3' });
  expect((await mirror.mirrorNetworkRequests(request)).responseHeaders).toEqual([
    { name: 'content-type', value: 'text/javascript' },
    { name: 'x-keep', value: '3' },
  ]);
});
test('the recorded document fragment is absent from the network request', async () => {
  const mirror = network({});
  mirror.registerDoctype(url + '#here', '<!DOCTYPE html>');
  const result = await mirror.mirrorNetworkRequests({ ...request, resourceType: 'Document' });
  expect(Buffer.from(result.body!, 'base64').toString()).toMatch(/^<!DOCTYPE html>/);
});
for (const operation of ['close', 'replace']) {
  test(operation + ' cancels pending readers and removes settled promises', async () => {
    const mirror = new MirrorNetwork({ loadResourceDetails: () => null as any });
    mirror.addRequestedResource({ url, method: 'GET' } as any);
    const read = mirror.mirrorNetworkRequests(request).then(
      () => 'resolved',
      e => e.constructor.name,
    );
    expect(mirror.waitForPendingResources.size).toBe(1);
    if (operation === 'close') mirror.close();
    else mirror.setResources([], () => null as any);
    expect(await Promise.race([read, new Promise(r => setImmediate(() => r('pending')))])).toBe(
      'CanceledPromiseError',
    );
    expect(mirror.waitForPendingResources.size).toBe(0);
  });
}

import { EventEmitter } from 'node:events';
import NetworkManager from '../lib/NetworkManager';
import Resources from '../lib/Resources';

const logger = { createChild: () => logger, info: vi.fn(), warn: vi.fn(), stats: vi.fn() };
function details(id: number) {
  return {
    id,
    url: new URL('https://example.test/'),
    method: 'GET',
    requestHeaders: {},
    requestTime: Date.now(),
  } as any;
}

test('resolve the exact registered request and cancel other waits on cleanup', async () => {
  const records = new Resources({ logger } as any);
  const a = details(1);
  const b = details(2);
  records.determineResourceType(a);
  records.determineResourceType(b);
  records.resolveBrowserRequest(b);
  const pending = (records as any).mitmRequestsPendingBrowserRequest;
  expect(pending.map((x: any) => x.browserRequestedPromise.isResolved)).toEqual([false, true]);
  const wait = pending[0].browserRequestedPromise.promise;
  records.cleanup();
  await expect(wait).rejects.toThrow(/Closing/);
  await b.browserHasRequested;
});

test('keep failed browser-only requests that have no proxy id', () => {
  const records = new Resources({ logger, commandMarker: { lastId: 42 } } as any);
  const resource = details(1);
  delete resource.id;
  resource.browserRequestId = 'browser-only';
  resource.resourceType = 'Stylesheet';
  const meta = records.onBrowserRequestFailed(1, 2, resource, new Error('failed'));
  expect(meta?.id).toBeTruthy();
  expect(meta?.frameId).toBe(2);
  expect(records.getForTab(1)).toEqual([meta]);
  records.cleanup();
});

test.each(['method', 'headers'])(
  'apply %s without a URL change and release Fetch ids',
  async field => {
    const devtools = Object.assign(new EventEmitter(), { send: vi.fn() });
    const manager = new NetworkManager(devtools as any, logger as any);
    const override =
      field === 'method' ? { method: 'POST' } : { headers: [{ name: 'X-Local', value: 'test' }] };
    const response = { requestId: 'fetch', ...override };
    await manager.setNetworkInterceptor(async () => response, false);
    const internal = manager as any;
    await internal.onRequestPaused({
      requestId: 'fetch',
      networkId: 'network',
      resourceType: 'Document',
      request: { url: 'https://example.test/', method: 'GET', headers: {} },
    });
    expect(devtools.send).toHaveBeenCalledWith('Fetch.continueRequest', response);
    const request = internal.requestsById.get('network');
    if (field === 'method') expect(request.method).toBe('POST');
    else expect(request.requestHeaders).toEqual({ 'X-Local': 'test' });
    internal.onLoadingFailed({ requestId: 'network', errorText: 'disconnected', timestamp: 1 });
    expect(internal.requestsById.size).toBe(0);
  },
);

test('emit a completed redirect before its failed destination', () => {
  const manager = new NetworkManager(new EventEmitter() as any, logger as any);
  const events: string[] = [];
  manager.on('resource-loaded', ({ resource }) => events.push('loaded:' + resource.status));
  manager.on('resource-failed', () => events.push('failed'));
  const request = {
    requestId: 'n',
    frameId: 'f',
    wallTime: 1,
    timestamp: 1,
    type: 'Document',
    loaderId: 'n',
    request: { url: 'https://example.test/', method: 'GET', headers: {} },
  };
  const internal = manager as any;
  internal.onNetworkRequestWillBeSent(request);
  internal.onNetworkRequestWillBeSent({
    ...request,
    request: { ...request.request, url: 'https://example.test/next' },
    redirectResponse: { url: request.request.url, status: 302, headers: {} },
  });
  internal.onLoadingFailed({ requestId: 'n', timestamp: 2, errorText: 'failed' });
  expect(events).toEqual(['loaded:302', 'failed']);
  expect(internal.navigationRequestIdsToLoaderId.size).toBe(0);
});

test.each(['early', 'late', 'timer'])('redirect headers stay with their own hop (%s)', order => {
  const manager = new NetworkManager(new EventEmitter() as any, logger as any);
  const internal = manager as any;
  const sent: any[] = [];
  const enriched: string[] = [];
  manager.on('resource-will-be-requested', ({ resource }) => sent.push(resource));
  manager.on('resource-was-requested', ({ resource }) => enriched.push(resource.url!.pathname));
  const extra = (value: string) =>
    internal.onNetworkRequestWillBeSentExtraInfo({
      requestId: 'chain',
      headers: { 'x-hop': value },
    });
  const begin = (path: string) =>
    internal.onNetworkRequestWillBeSent({
      requestId: 'chain',
      frameId: 'f',
      wallTime: 1,
      timestamp: 1,
      type: 'Document',
      loaderId: 'chain',
      request: { url: 'https://example.test/' + path, method: 'GET', headers: {} },
      redirectResponse:
        path === 'b' ? { url: 'https://example.test/a', status: 302, headers: {} } : undefined,
      redirectHasExtraInfo: path === 'b',
    });
  begin('a');
  if (order === 'timer') internal.doEmitResourceRequested('chain');
  if (order !== 'late') extra('first');
  if (order === 'early') extra('second');
  begin('b');
  if (order === 'timer') internal.doEmitResourceRequested('chain');
  if (order === 'late') extra('first');
  if (order !== 'early') extra('second');
  internal.onLoadingFailed({ requestId: 'chain', timestamp: 2, errorText: 'end' });
  expect(sent.map(hop => [hop.url.pathname, hop.requestHeaders['x-hop']])).toEqual([
    ['/a', 'first'],
    ['/b', 'second'],
  ]);
  if (order === 'timer') expect(enriched).toEqual(['/a', '/b']);
});

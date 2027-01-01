import IResourceSummary from '@stag-org/hero-interfaces/IResourceSummary';
import { Protocol } from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import MirrorNetwork from '../lib/MirrorNetwork';

function resource(id: number, url: string, contentType: string): IResourceSummary {
  return {
    id,
    tabId: 1,
    frameId: 1,
    url,
    method: 'GET',
    type: 'Image',
    statusCode: 200,
    contentType,
    hasResponse: true,
  } as IResourceSummary;
}

function requestFor(url: string, resourceType = 'Image'): Protocol.Fetch.RequestPausedEvent {
  return {
    requestId: `request-${url}`,
    resourceType,
    request: { url, method: 'GET', headers: {} },
  } as unknown as Protocol.Fetch.RequestPausedEvent;
}

describe('MirrorNetwork', () => {
  it('answers the last recorded response of a URL when each response is used once (#203)', async () => {
    const network = new MirrorNetwork({
      ignoreJavascriptRequests: true,
      useResourcesOnce: true,
      loadResourceDetails: id => ({
        body: Buffer.from(`image ${id}`),
        headers: { 'Content-Type': 'image/png' },
        statusCode: 200,
      }),
    });
    const url = 'https://site.test/image.png';
    network.addResource(resource(1, url, 'image/png'));
    network.addResource(resource(2, url, 'image/png'));

    for (let i = 0; i < 2; i += 1) {
      const response = await network.mirrorNetworkRequests(requestFor(url));
      expect(response.responseCode).toBe(200);
      expect(Buffer.from(response.body ?? '', 'base64').toString()).toBe(`image ${i + 1}`);
    }
    // all used: a third request is not found
    await expect(network.mirrorNetworkRequests(requestFor(url))).resolves.toMatchObject({
      responseCode: 404,
    });
  });

  it('blanks a JSON response by its own content type when it is the last one (#203)', async () => {
    const loadResourceDetails = vi.fn();
    const network = new MirrorNetwork({
      ignoreJavascriptRequests: true,
      useResourcesOnce: true,
      loadResourceDetails,
    });
    const url = 'https://site.test/data';
    network.addResource(resource(1, url, 'application/json'));

    const response = await network.mirrorNetworkRequests(requestFor(url, 'Fetch'));
    expect(response).toMatchObject({
      responseCode: 200,
      body: '',
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
    });
    expect(loadResourceDetails).not.toHaveBeenCalled();
  });
});

it('answers a paused request even when the stored response disappeared', async () => {
  const network = new MirrorNetwork({
    ignoreJavascriptRequests: true,
    useResourcesOnce: true,
    loadResourceDetails: () => {
      throw new Error('record missing');
    },
  });
  const url = 'https://site.test/missing.png';
  network.addResource(resource(1, url, 'image/png'));
  await expect(network.mirrorNetworkRequests(requestFor(url))).resolves.toMatchObject({
    responseCode: 504,
    requestId: 'request-' + url,
  });
});

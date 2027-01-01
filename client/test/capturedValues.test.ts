import DetachedElements from '../lib/DetachedElements';
import DetachedResource from '../lib/DetachedResource';
import { createResource } from '../lib/Resource';

it('refreshes live collections and isolates getter descriptors between detachments', async () => {
  const raw = { resource: { response: { buffer: Buffer.from('hello') } } } as any;
  expect(new DetachedResource(raw).text).toBe('hello');
  expect(new DetachedResource(raw).text).toBe('hello');
  expect(raw.resource.response.text).toBeUndefined();
  const getDetachedElements = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{}]);
  const collection = new DetachedElements(
    Promise.resolve({ getDetachedElements } as any),
    Promise.resolve('id'),
  );
  expect(await collection.getRawDetails('x')).toHaveLength(0);
  expect(await collection.getRawDetails('x')).toHaveLength(1);
  expect(createResource(Promise.resolve({} as any), { type: 'Websocket', id: 123 } as any).id).toBe(
    123,
  );
});

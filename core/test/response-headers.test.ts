import { ServerResponse, IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import Tab from '../lib/Tab';

async function respond(headers: unknown) {
  const interceptorHandlers: any[] = [];
  const owner = { session: { mitmRequestSession: { interceptorHandlers } } };
  Tab.prototype.setInterceptedResources.call(owner, [
    { url: 'https://example.test', headers },
  ] as any);
  const response = new ServerResponse(new IncomingMessage(new Socket()));
  await interceptorHandlers[0].handlerFn(null, null, null, response);
  return response.getHeaders();
}
test('header pairs use names and preserve repeated fields', async () => {
  expect(
    await respond([
      { name: 'Content-Type', value: 'text/html' },
      { name: 'X-Tag', value: 'one' },
      { name: 'x-tag', value: 'two' },
    ]),
  ).toEqual({ 'content-type': 'text/html', 'x-tag': ['one', 'two'] });
});
test('a header map is unchanged', async () => {
  expect(await respond({ 'Content-Type': 'text/plain' })).toEqual({ 'content-type': 'text/plain' });
});

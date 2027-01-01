import DevtoolsSessionLogger from '../lib/DevtoolsSessionLogger';

function record(message: object) {
  const stats = vi.fn();
  const logger = new DevtoolsSessionLogger({ logger: { createChild: () => ({ stats }) } } as any);
  const receive = vi.fn();
  logger.on('devtools-message', receive);
  (logger as any).onEventReceive({ sessionType: 'page' }, message);
  expect(receive).toHaveBeenCalledOnce();
  logger.close();
  return [receive.mock.calls[0][0], stats.mock.calls[0][1]];
}

test('log request fields without altering the event delivered to other consumers', () => {
  const request = Object.freeze({
    postData: 'x'.repeat(125),
    postDataEntries: [{ bytes: 'secret' }],
  });
  for (const event of record({ method: 'Network.requestWillBeSent', params: { request } })) {
    expect(event.params.request.postData).toContain('[truncated 25 chars]');
    expect(event.params.request.postDataEntries).toBe('REMOVED FOR LOGS');
  }
  expect(request.postData).toHaveLength(125);
});
test('limit nested WebSocket frame payloads', () => {
  const response = Object.freeze({ payloadData: 'a'.repeat(100) });
  for (const event of record({ method: 'Network.webSocketFrameSent', params: { response } })) {
    expect(event.params.response.payloadData).toContain('[truncated 50 chars]');
  }
});
test.each([
  ['Network.getResponseBody', 'body'],
  ['Page.captureScreenshot', 'data'],
])('omit %s payloads', (method, field) => {
  const result = Object.freeze({ [field]: 'secret' });
  for (const event of record({ method, result })) {
    expect(event.result).toEqual({ [field]: '[truncated 6 chars]' });
  }
});

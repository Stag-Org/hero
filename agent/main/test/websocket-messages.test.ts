import Resources from '../lib/Resources';
import WebsocketMessages from '../lib/WebsocketMessages';

function fixture() {
  const logger = { createChild: () => logger, warn: vi.fn() };
  const websocketMessages = new WebsocketMessages(logger as any);
  const tracker = new Resources({ logger, websocketMessages } as any);
  const record = (browserRequestId: string, message: Buffer | string) =>
    websocketMessages.record(
      {
        browserRequestId,
        resourceId: undefined,
        message,
        timestamp: 20,
        lastCommandId: 4,
        isFromServer: true,
      },
      true,
    );
  const upgrade = (id: string, resourceId: number) =>
    tracker.trackBrowserRequestToResourceId(id, { id: resourceId, type: 'Websocket' } as any);
  return { websocketMessages, record, upgrade, logger };
}

test('early websocket frames are replayed once and only for the matching upgrade', () => {
  const { websocketMessages, record, upgrade } = fixture();
  const receive = vi.fn();
  websocketMessages.listen(2, receive);
  record('a', 'one');
  record('b', 'other');
  record('a', Buffer.from('two'));
  expect(receive).not.toHaveBeenCalled();
  upgrade('a', 2);
  upgrade('a', 2);
  upgrade('b', 3);
  expect(receive).toHaveBeenCalledTimes(2);
  expect(websocketMessages.getMessages(2).map(x => x.message)).toEqual(['one', Buffer.from('two')]);
  expect(websocketMessages.getMessages(3)[0]).toMatchObject({
    message: 'other',
    timestamp: 20,
    source: 'server',
  });
});
test('pending frame storage is bounded and released on timeout and cleanup', () => {
  vi.useFakeTimers();
  try {
    const { websocketMessages, record, upgrade, logger } = fixture();
    record('a', Buffer.alloc(4 * 1024 * 1024));
    record('a', 'over');
    expect(logger.warn).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(30000);
    upgrade('a', 1);
    expect(websocketMessages.getMessages(1)).toHaveLength(0);
    record('b', 'pending');
    websocketMessages.cleanup();
    upgrade('b', 2);
    expect(websocketMessages.getMessages(2)).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

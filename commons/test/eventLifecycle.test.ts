import { execFileSync } from 'node:child_process';
import EventSubscriber from '../lib/EventSubscriber';
import TypedEventEmitter from '../lib/TypedEventEmitter';

type Events = { value: number; error: Error };
test.each(['once', 'prependOnceListener'] as const)('%s replays exactly once', method => {
  const events = new TypedEventEmitter<Events>();
  events.storeEventsWithoutListeners = true;
  events.emit('value', 1);
  events.emit('value', 2);
  const handler = vi.fn();
  const added = vi.fn();
  events.onEventListenerAdded = added;
  events[method]('value', handler, true);
  events.emit('value', 3);
  expect(handler.mock.calls).toEqual([[1]]);
  expect(added).toHaveBeenCalledTimes(1);
  expect(events.listenerCount('value')).toBe(0);
});
test('restores the fallback after firing and removing error handlers', () => {
  const events = new TypedEventEmitter<Events>();
  const error = vi.fn();
  events.setEventsToLog({ error } as any, []);
  const handler = vi.fn();
  const cause = new Error('cause');
  events.once('error', handler);
  events.emit('error', cause);
  expect(handler).toHaveBeenCalledOnce();
  expect(error).not.toHaveBeenCalled();
  events.emit('error', cause);
  events.on('error', handler);
  events.removeListener('error', handler);
  events.emit('error', cause);
  expect(error).toHaveBeenCalledTimes(2);
  expect(events.listenerCount('error')).toBe(1);
});
test('passes the fallback error as structured log data', () => {
  const events = new TypedEventEmitter<Events>();
  const error = vi.fn();
  events.setEventsToLog({ error } as any, []);
  const cause = new Error('cause');
  events.emit('error', cause);
  expect(error).toHaveBeenCalledWith('EventListenerError', { error: cause });
});
test('abandoned canceled waits are handled while awaited waits still reject', async () => {
  const script = `
    const Events = require(${JSON.stringify(require.resolve('../lib/TypedEventEmitter'))}).default;
    const events = new Events();
    events.waitOn('value');
    events.cancelPendingEvents('stopped');
  `;
  const events = new TypedEventEmitter<Events>();
  const wait = events.waitOn('value');
  events.cancelPendingEvents('stopped');
  await expect(wait).rejects.toThrow('stopped');
  expect(events.listenerCount('value')).toBe(0);
  execFileSync(process.execPath, ['--unhandled-rejections=strict', '-e', script], {
    stdio: 'pipe',
  });
});
test('closing during replay removes the in-progress subscription', () => {
  const events = new TypedEventEmitter<Events>();
  const subscriber = new EventSubscriber();
  events.storeEventsWithoutListeners = true;
  events.emit('value', 1);
  const handler = vi.fn(() => subscriber.close());
  subscriber.on(events, 'value', handler, true);
  events.emit('value', 2);
  expect(handler).toHaveBeenCalledOnce();
  expect(events.listenerCount('value')).toBe(0);
});
test('ending an old group cannot remove a later registration', () => {
  const events = new TypedEventEmitter<Events>();
  const subscriber = new EventSubscriber();
  const handler = vi.fn();
  subscriber.group('old', subscriber.on(events, 'value', handler));
  subscriber.close();
  subscriber.on(events, 'value', handler);
  subscriber.endGroup('old');
  events.emit('value', 1);
  expect(handler).toHaveBeenCalledOnce();
  subscriber.close();
  expect(events.listenerCount('value')).toBe(0);
});

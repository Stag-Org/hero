import CoreEventHeap from '../lib/CoreEventHeap';
import CoreTab from '../lib/CoreTab';
import AwaitedEventTarget from '../lib/AwaitedEventTarget';
import DomStateHandler from '../lib/DomStateHandler';
import { EventEmitter } from 'node:events';

it('dispatches buffered events in arrival order after registration', async () => {
  const sent = vi.fn().mockResolvedValue({ listenerId: 'id' });
  const heap = new CoreEventHeap(
    {} as any,
    { sendRequest: sent } as any,
    {} as any,
    { getCurrent: () => [] } as any,
  );
  const received: number[] = [];
  const registration = heap.addListener(null, 'event', (n: number) => received.push(n));
  let reply!: (result: { listenerId: string }) => void;
  sent.mockReturnValueOnce(
    new Promise(resolve => {
      reply = resolve;
    }),
  );
  const pending = heap.addListener(null, 'other', vi.fn());
  heap.incomingEvent({} as any, 'id', [1]);
  await registration;
  heap.incomingEvent({} as any, 'id', [2]);
  await Promise.resolve();
  reply({ listenerId: 'other' });
  await pending;
  await new Promise(resolve => setImmediate(resolve));
  expect(received).toEqual([1, 2]);
});
it('keeps the listener flow id when the queue has stale metadata', async () => {
  const addListener = vi.fn();
  const tab = Object.assign(Object.create(CoreTab.prototype), {
    eventHeap: { addListener },
    commandQueue: { commandMetadata: { flowCommandId: undefined } },
  });
  await tab.addEventListener(null, 'event', vi.fn(), {}, { flowCommandId: 8 });
  expect(addListener.mock.calls[0][4].flowCommandId).toBe(8);
});
it('a one-shot handler runs once even during a burst', async () => {
  const target = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  const events = new AwaitedEventTarget<{ event: () => void }>(() => ({
    target: Promise.resolve(target as any),
  }));
  const fn = vi.fn();
  await events.once('event', fn);
  const listener = target.addEventListener.mock.calls[0][2];
  await Promise.all([listener(), listener()]);
  expect(fn).toHaveBeenCalledOnce();
});
it('a disconnect settles a registered DOM wait and removes its listener', async () => {
  const connection = new EventEmitter();
  const tab = Object.assign(Object.create(CoreTab.prototype), {
    connection,
    commandQueue: { intercept: async () => {} },
    addEventListener: async () => {},
    removeEventListener: async () => {},
  });
  const state = new DomStateHandler({ all: () => {} }, undefined, tab, []);
  const wait = state.waitFor(200);
  await new Promise(resolve => setImmediate(resolve));
  connection.emit('disconnected');
  await expect(wait).rejects.toThrow(/disconnected/);
  expect(connection.listenerCount('disconnected')).toBe(0);
});

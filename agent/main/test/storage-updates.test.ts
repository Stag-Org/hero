import { EventEmitter } from 'node:events';
import DomStorageTracker from '../lib/DomStorageTracker';

const origin = 'https://example.org';
function fixture() {
  const events = new EventEmitter();
  const tracker = new DomStorageTracker(
    { devtoolsSession: events, frames: [] } as any,
    undefined,
    {} as any,
    { createChild: () => ({}) } as any,
    true,
  );
  const changes = vi.fn();
  tracker.on('dom-storage-updated', changes);
  const send = (kind: string, value: string, isLocalStorage = true, site = origin, key = 'theme') =>
    events.emit('DOMStorage.domStorageItem' + kind, {
      storageId: { isLocalStorage, securityOrigin: site },
      key,
      newValue: value,
    });
  return { tracker, send, changes };
}
test.each([true, false])('start from an update without seeing an add (local %s)', local => {
  const { tracker, send, changes } = fixture();
  const list = local ? 'localStorage' : 'sessionStorage';
  send('Updated', 'blue', local);
  expect(tracker.storageByOrigin[origin][list]).toEqual([['theme', 'blue']]);
  expect(changes).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ action: 'update', type: list, key: 'theme', value: 'blue' }),
  );
  send('Updated', '', local);
  expect(tracker.storageByOrigin[origin][list]).toEqual([['theme', '']]);
  send('Removed', '', local);
  expect(tracker.storageByOrigin[origin][list]).toEqual([]);
  tracker.close();
});
test('separate stores retain one current value per key when events are replayed', () => {
  const { tracker, send } = fixture();
  send('Added', 'other', false);
  send('Added', 'large', true, origin, 'font');
  send('Updated', 'blue');
  send('Added', 'green');
  send('Updated', 'yellow');
  send('Updated', 'red', true, 'https://example.net');
  expect(tracker.storageByOrigin[origin].localStorage).toEqual([
    ['font', 'large'],
    ['theme', 'yellow'],
  ]);
  expect(tracker.storageByOrigin[origin].sessionStorage).toEqual([['theme', 'other']]);
  expect(tracker.storageByOrigin['https://example.net'].localStorage).toEqual([['theme', 'red']]);
  tracker.close();
});
test('normal updates retain order and removals do not create entries', () => {
  const { tracker, send } = fixture();
  send('Added', 'green');
  send('Added', 'large', true, origin, 'font');
  send('Updated', 'blue');
  send('Removed', '', true, origin, 'missing');
  expect(tracker.storageByOrigin[origin].localStorage).toEqual([
    ['theme', 'blue'],
    ['font', 'large'],
  ]);
  tracker.close();
});

import { ILogEntry, LogEvents } from '../lib/Logger';

test('gives each subscriber its own id, so unsubscribing one leaves the others subscribed (#193)', () => {
  const received: string[] = [];
  const first = LogEvents.subscribe(() => received.push('first'));
  const second = LogEvents.subscribe(() => received.push('second'));
  LogEvents.unsubscribe(first);
  const third = LogEvents.subscribe(() => received.push('third'));
  try {
    expect(new Set([first, second, third]).size).toBe(3);

    LogEvents.broadcast({ level: 'info', action: 'test' } as ILogEntry);
    expect(received.sort()).toEqual(['second', 'third']);
  } finally {
    LogEvents.unsubscribe(second);
    LogEvents.unsubscribe(third);
  }
});

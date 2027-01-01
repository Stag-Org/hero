import Page from '../lib/Page';
import Frame from '../lib/Frame';
import Resolvable from '@stag-org/commons/lib/Resolvable';

function fixture(play: (groups: unknown, pending: Resolvable<void>) => void) {
  const frame = Object.create(Frame.prototype);
  const events = { on: vi.fn(() => ({})), off: vi.fn() };
  Object.assign(frame, {
    events,
    navigationsObserver: { waitForLoad: async () => {} },
    waitTimeouts: [],
    interactor: { play },
  });
  return frame;
}

test('completed and rejected interactions unregister their own deadline', async () => {
  const frame = fixture((_, pending) => pending.resolve());
  const existing = { reject: vi.fn() };
  frame.waitTimeouts.push(existing);
  for (let i = 0; i < 25; i += 1) await frame.interact([]);
  frame.interactor.play = (_: unknown, pending: Resolvable<void>) =>
    pending.reject(new Error('failed'));
  await expect(frame.interact([])).rejects.toThrow('failed');
  expect(frame.waitTimeouts).toEqual([existing]);
});

test('closed page input readiness does not read the released context', async () => {
  const page = Object.create(Page.prototype);
  Object.assign(page, { isClosing: true, browserContext: null });
  await expect(page.waitForInputReady()).resolves.toBeUndefined();
});

test.each([
  { command: 'waitForMillis', delayMillis: 150000 },
  { command: 'type', keyboardCommands: [{ string: 'a'.repeat(1500) }] },
])('allow a long $command step to finish', async step => {
  vi.useFakeTimers();
  try {
    const frame = fixture((_, pending) => {
      setTimeout(() => pending.resolve(), 180000);
    });
    const done = frame.interact([step]).catch((error: Error) => error);
    await vi.advanceTimersByTimeAsync(180001);
    expect(await done).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});

test('a stalled operation still expires with a useful reason', async () => {
  vi.useFakeTimers();
  try {
    const frame = fixture(() => {});
    const done = frame.interact([]).catch((error: Error) => error);
    await vi.advanceTimersByTimeAsync(120001);
    expect((await done).message).toMatch(/interaction/i);
  } finally {
    vi.useRealTimers();
  }
});

import { EventEmitter } from 'node:events';
import FrameNavigationsObserver from '../lib/FrameNavigationsObserver';
import { LoadStatus } from '@stag-org/unblocked-specification/agent/browser/Location';

function fixture() {
  const top = { startCommandId: 2, statusChanges: new Map<string, number>() };
  const nav = Object.assign(new EventEmitter(), {
    top,
    frame: { frameId: 'a', page: { browserContext: { commandMarker: {} } } },
    logger: { createChild: () => ({ info: vi.fn() }) },
    getPaintStableStatus: (): { isStable: boolean } => ({
      isStable: nav.top.statusChanges.has(LoadStatus.AllContentLoaded),
    }),
  });
  const observer = new FrameNavigationsObserver(nav as any);
  return { nav, observer };
}
test.each(['already', 'later', 'paint'])(
  'ignore a document before the requested command (%s)',
  async mode => {
    const { nav, observer } = fixture();
    if (mode === 'already') nav.top.statusChanges.set(LoadStatus.AllContentLoaded, 1);
    const status = mode === 'paint' ? LoadStatus.PaintingStable : LoadStatus.AllContentLoaded;
    const pending = observer.waitForLoad(status, { sinceCommandId: 3, timeoutMs: 500 });
    nav.top.statusChanges.set(LoadStatus.AllContentLoaded, 2);
    nav.emit('status-change');
    const expected = {
      startCommandId: 3,
      statusChanges: new Map<string, number>([[LoadStatus.AllContentLoaded, 3]]),
    };
    nav.top = expected;
    nav.emit('status-change');
    await expect(pending).resolves.toBe(expected);
  },
);
test('an unbounded wait still accepts the current document', async () => {
  const { nav, observer } = fixture();
  nav.top.statusChanges.set(LoadStatus.AllContentLoaded, 1);
  await expect(observer.waitForLoad(LoadStatus.AllContentLoaded)).resolves.toBe(nav.top);
});
test('a paint fallback belongs only to the document that scheduled it', async () => {
  vi.useFakeTimers();
  try {
    const { nav, observer } = fixture();
    Object.assign(nav, {
      getPaintStableStatus: () =>
        nav.top.startCommandId === 2
          ? { isStable: false, timeUntilReadyMs: 80 }
          : { isStable: true },
    });
    const result = vi.fn();
    const pending = observer
      .waitForLoad(LoadStatus.PaintingStable, { timeoutMs: 500 })
      .then(result);
    nav.top = { startCommandId: 3, statusChanges: new Map() };
    await vi.advanceTimersByTimeAsync(100);
    const stale = result.mock.calls.length;
    nav.emit('status-change');
    await pending;
    expect(stale).toBe(0);
    expect(result).toHaveBeenCalledWith(nav.top);
  } finally {
    vi.useRealTimers();
  }
});
function entry(
  url: string,
  id: number,
  reason: string,
  status: string = LoadStatus.AllContentLoaded,
) {
  return {
    startCommandId: id,
    navigationReason: reason,
    finalUrl: url,
    statusChanges: new Map([[status, 1]]),
  };
}
test('one extra route character counts, a trailing slash alone does not', async () => {
  const { nav, observer } = fixture();
  const first = entry('/items/1', 1, 'goto');
  const second = entry('/items/12', 2, 'inPage');
  Object.assign(nav, { history: [first, second] });
  await expect(
    observer.waitForLocation('change', { sinceCommandId: 2, timeoutMs: 50 }),
  ).resolves.toBe(second);
  const slash = entry('/items/12/', 3, 'inPage');
  const real = entry('/different', 4, 'goto');
  Object.assign(nav, { history: [first, second, slash, real] });
  await expect(
    observer.waitForLocation('change', { sinceCommandId: 3, timeoutMs: 50 }),
  ).resolves.toBe(real);
});
test('reload chooses the destination instead of a redirected hop', async () => {
  const { nav, observer } = fixture();
  const redirect = entry('/old', 2, 'reload', LoadStatus.HttpRedirected);
  const final = entry('/new', 2, 'reload');
  Object.assign(nav, { history: [redirect, final] });
  await expect(
    observer.waitForLocation('reload', { sinceCommandId: 2, timeoutMs: 50 }),
  ).resolves.toBe(final);
});

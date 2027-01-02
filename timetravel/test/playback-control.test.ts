import { EventEmitter } from 'node:events';
import TimetravelTab from '../player/TimetravelTab';

function setup() {
  const mirror = Object.assign(new EventEmitter(), { load: vi.fn().mockResolvedValue(undefined) });
  const ticks = [0, 100, 200, 300].map((timestamp, i) => ({
    timestamp,
    commandId: i + 1,
    paintEventIndex: i,
    timelineOffsetPercent: i * 30,
  }));
  const tab = new TimetravelTab({ tabId: 1, ticks } as any, mirror as any);
  return { tab, mirror };
}
afterEach(() => {
  vi.useRealTimers();
});
test('a fresh tab loads zero and never steps behind the beginning', async () => {
  const { tab, mirror } = setup();
  expect(await tab.step('back')).toBe(false);
  await tab.setTimelineOffset(0);
  expect(mirror.load).toHaveBeenCalledWith(0);
  expect(tab.currentTickIndex).toBe(0);
});
test('retry seeks after the mirror rejects', async () => {
  const { tab, mirror } = setup();
  await tab.loadTick(0);
  mirror.load.mockRejectedValueOnce(new Error('not ready'));
  await expect(tab.loadTick(1)).rejects.toThrow('not ready');
  expect(tab.currentTickIndex).toBe(0);
  await tab.loadTick(1);
  expect(mirror.load.mock.calls).toEqual([[0], [1], [1]]);
});
test('a 40ms deficit is recovered once', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const { tab } = setup();
  const times: number[] = [];
  const playing = tab.play(() => {
    times.push(Date.now());
    if (times.length === 1) vi.setSystemTime(140);
  });
  await vi.runAllTimersAsync();
  await playing;
  expect(times).toEqual([0, 140, 200, 300]);
});
test('close releases the playback delay and prevents more callbacks', async () => {
  vi.useFakeTimers();
  const { tab } = setup();
  const callback = vi.fn();
  const playing = tab.play(callback);
  await vi.advanceTimersByTimeAsync(1);
  tab.close();
  await vi.runAllTimersAsync();
  await playing;
  expect(callback).toHaveBeenCalledTimes(1);
  expect(tab.isPlaying).toBe(false);
});
test('a restart cannot revive an old playback loop', async () => {
  vi.useFakeTimers();
  const { tab } = setup();
  const old = vi.fn(),
    current = vi.fn();
  const one = tab.play(old);
  await vi.advanceTimersByTimeAsync(1);
  tab.pause();
  const two = tab.play(current);
  await vi.runAllTimersAsync();
  await Promise.all([one, two]);
  expect(old).toHaveBeenCalledTimes(1);
  expect(current).toHaveBeenCalledTimes(4);
});
test('failed playback releases automatic mode', async () => {
  const { tab, mirror } = setup();
  mirror.load.mockRejectedValueOnce(new Error('missing recording'));
  await expect(tab.play()).rejects.toThrow('missing recording');
  expect(tab.isPlaying).toBe(false);
});

test('seeking inside a tick updates the offset without replaying the paint', async () => {
  const { tab, mirror } = setup();
  await tab.setTimelineOffset(0);
  await tab.setTimelineOffset(15);
  expect(tab.currentTimelineOffsetPct).toBe(15);
  expect(mirror.load).toHaveBeenCalledTimes(1);
});

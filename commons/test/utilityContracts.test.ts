import { execFileSync } from 'node:child_process';
import { debounce } from '../lib/asyncUtils';
import addGlobalInstance from '../lib/addGlobalInstance';
import { pick, omit } from '../lib/objectUtils';
import Signals from '../lib/Signals';

test('continuous input runs by maxWait with the latest arguments, then starts a fresh window', () => {
  vi.useFakeTimers();
  try {
    const callback = vi.fn();
    const run = debounce(callback, 100, 500);
    for (let i = 0; i < 10; i += 1) {
      run(i);
      vi.advanceTimersByTime(50);
    }
    expect(callback.mock.calls).toEqual([[9]]);
    vi.advanceTimersByTime(1000);
    run(20);
    expect(callback).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(100);
    expect(callback.mock.calls).toEqual([[9], [20]]);
  } finally {
    vi.useRealTimers();
  }
});
test('an unregistered subclass keeps native instanceof behavior', () => {
  class Parent {}
  class Child extends Parent {}
  class Sibling extends Parent {}
  addGlobalInstance(Parent);
  expect(new Child() instanceof Child).toBe(true);
  expect(new Child() instanceof Parent).toBe(true);
  expect(new Sibling() instanceof Child).toBe(false);
  expect(new Parent() instanceof Child).toBe(false);
});
test('pick and omit describe complementary fields', () => {
  const original = { chosen: 'yes', other: 42 };
  const selected: { chosen: string } = pick(original, ['chosen']);
  expect(selected).toEqual({ chosen: 'yes' });
  expect(omit(original, ['chosen'])).toEqual({ other: 42 });
});
test('missing signals are ignored on registration, cancellation and cleanup', () => {
  const controller = new AbortController();
  const missing = undefined;
  const signal = Signals.any(missing, controller.signal, missing);
  expect(signal.aborted).toBe(false);
  controller.abort();
  expect(signal.aborted).toBe(true);
  signal.clear();
  const preAborted = Signals.any(controller.signal, missing);
  expect(preAborted.aborted).toBe(true);
  preAborted.clear();
});
test('home paths containing metacharacters are literal and replace every occurrence', () => {
  const script = `
    require('node:os').homedir = () => '/test/a.b[1]';
    const { cleanHomeDir } = require(${JSON.stringify(require.resolve('../lib/dirUtils'))});
    process.stdout.write(cleanHomeDir('/test/a.b[1]/x /test/aXb1/y /test/a.b[1]/z'));
  `;
  expect(execFileSync(process.execPath, ['-e', script], { encoding: 'utf8' })).toBe(
    '~/x /test/aXb1/y ~/z',
  );
});

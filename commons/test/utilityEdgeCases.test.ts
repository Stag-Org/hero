import { getDataDirectory } from '../lib/dirUtils';
import { AbortError, UlixeeError } from '../lib/errors';
import LruCache from '../lib/LruCache';
import { Log } from '../lib/Logger';
import TypeSerializer from '../lib/TypeSerializer';
import { escapeUnescapedChar } from '../lib/utils';
import Resolvable from '../lib/Resolvable';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it('refreshes falsy entries', () => {
  const cache = new LruCache<number>(2);
  cache.set('zero', 0);
  cache.set('one', 1);
  expect(cache.get('zero')).toBe(0);
  cache.set('two', 2);
  expect(cache.get('one')).toBeUndefined();
  expect(cache.get('zero')).toBe(0);
});
it('escapes adjacent characters without double escaping', () => {
  expect(escapeUnescapedChar('\\??', '?')).toBe('\\?\\?');
  expect(escapeUnescapedChar('x', '')).toBe('x');
});
it('expands the data placeholder once', () => {
  vi.stubEnv('ULX_DATA_DIR', '<DATA>/sample');
  expect(getDataDirectory()).toMatch(/[/\\]sample$/);
});
it('honors explicit debug includes and exclusions', () => {
  const level = (file: string) =>
    new Log({ filename: '/lib/node_modules/@stag-org/' + file } as NodeModule).level;
  vi.stubEnv('DEBUG', 'ulx,ulx:devtools');
  expect(level('agent/DevtoolsSessionLogger.js')).toBe('stats');
  vi.stubEnv('DEBUG', '*,-ulx:devtools');
  expect(level('agent/DevtoolsSessionLogger.js')).toBe('error');
  vi.stubEnv('DEBUG', 'hero');
  expect(level('hero-core/Session.js')).toBe('stats');
});
it('keeps nested errors and caller markers', () => {
  const outer = new UlixeeError('outer', 'OUT');
  Object.defineProperty(outer, 'cause', { value: new AbortError() });
  const restored = TypeSerializer.parse(TypeSerializer.stringify(outer), 'CALLER');
  expect(restored).toBeInstanceOf(UlixeeError);
  expect(restored.cause).toBeInstanceOf(AbortError);
  expect(restored.cause.stack).toContain('CALLER');
});
it('reports the default timeout in its stack', async () => {
  vi.useFakeTimers();
  const pending = new Resolvable<void>(50);
  const assertion = expect(pending.promise).rejects.toMatchObject({
    stack: expect.stringContaining('TimeoutError: Timeout waiting for promise'),
  });
  await vi.advanceTimersByTimeAsync(50);
  await assertion;
});

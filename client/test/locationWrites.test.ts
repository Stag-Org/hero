import AwaitedPath from '@stag-org/awaited-dom/base/AwaitedPath';
import { createLocation } from '@stag-org/awaited-dom/impl/create';
import '../lib/SetupAwaitedHandler';

test('separate Location wrappers on a frame see writes in order', async () => {
  const execJsPath = vi.fn().mockResolvedValue({ value: undefined });
  const coreFrame = Promise.resolve({ execJsPath });
  const location = () =>
    createLocation(new AwaitedPath(null, 'document', 'location'), { coreFrame });
  location().hash = '#first';
  location().search = '?second';
  await location().href;
  expect(execJsPath.mock.calls.map(([path]) => path.at(-1))).toEqual([
    ['__setLocationProperty__', 'hash', '#first'],
    ['__setLocationProperty__', 'search', '?second'],
    'href',
  ]);
});

test('a rejected write is reported on the next read without poisoning later reads', async () => {
  const execJsPath = vi
    .fn()
    .mockRejectedValueOnce(new Error('write failed'))
    .mockResolvedValue({ value: '#ok' });
  const location = createLocation(new AwaitedPath(null, 'location'), {
    coreFrame: Promise.resolve({ execJsPath }),
  });
  location.hash = '#next';
  await expect(location.hash).rejects.toThrow('write failed');
  await expect(location.hash).resolves.toBe('#ok');
  expect(execJsPath.mock.calls[0][0].at(-1)).toEqual(['__setLocationProperty__', 'hash', '#next']);
});

test('a read issued before a write still sees the old value', async () => {
  const execJsPath = vi.fn().mockResolvedValue({ value: '#old' });
  const location = createLocation(new AwaitedPath(null, 'location'), {
    coreFrame: Promise.resolve({ execJsPath }),
  });
  const reading = location.hash;
  location.hash = '#new';
  await reading;
  await location.hash;
  expect(execJsPath.mock.calls.map(([path]) => path.at(-1))).toEqual([
    'hash',
    ['__setLocationProperty__', 'hash', '#new'],
    'hash',
  ]);
});

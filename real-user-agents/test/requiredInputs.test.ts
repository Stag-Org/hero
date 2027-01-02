import {
  chromiumVersions,
  importConcurrency,
  requireAll,
  requireTunnel,
} from '../scripts/requiredInputs';

test('required imports settle before a failure is returned', async () => {
  const events: string[] = [];
  const tasks = [
    Promise.reject(new Error('driver quit')),
    Promise.resolve().then(() => events.push('collected')),
  ];
  await expect(requireAll(tasks, () => events.push('saved'))).rejects.toThrow(AggregateError);
  expect(events).toEqual(['collected', 'saved']);
});
test('invalid tag lists cannot replace the last successful catalog', () => {
  for (const raw of [null, undefined, [], ['pre_blink_merge']])
    expect(() => chromiumVersions(raw)).toThrow();
  expect(chromiumVersions(['pre_blink_merge', '123.0.10.1'])).toEqual(['123.0.10.1']);
});

test('validates the requested budget before any remote work', () => {
  expect(importConcurrency('1')).toBe(1);
  expect(importConcurrency('')).toBe(5);
  for (const input of ['0', '-1', '3.7', 'Infinity', 'invalid'])
    expect(() => importConcurrency(input)).toThrow('BROWSERSTACK_PARALLEL');
});

test('a failed tunnel aborts startup without logging provider error details', async () => {
  await expect(requireTunnel(callback => callback(new Error('private detail')))).rejects.toThrow(
    /^BrowserStack tunnel startup failed$/,
  );
  await expect(requireTunnel(callback => callback())).resolves.toBeUndefined();
});

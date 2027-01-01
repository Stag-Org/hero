import { chromiumVersions, requireAll } from '../scripts/requiredInputs';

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

import Tab from '../lib/Tab';

test('a zero delay settles without leaving a pending timer', async () => {
  const waitTimeouts: unknown[] = [];
  const done = Tab.prototype.waitForMillis.call({ waitTimeouts }, 0).then(() => true);
  expect(await Promise.race([done, Promise.resolve().then(() => false)])).toBe(true);
  expect(waitTimeouts).toEqual([]);
});
test('a positive delay is registered and cleared normally', async () => {
  const waitTimeouts: unknown[] = [];
  const wait = Tab.prototype.waitForMillis.call({ waitTimeouts }, 5);
  expect(waitTimeouts).toHaveLength(1);
  await wait;
  expect(waitTimeouts).toEqual([]);
});

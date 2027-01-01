import HeroMcpSession from '../lib/HeroMcpSession';
test('tools serialize and a failure does not strand the queue', async () => {
  const session = new HeroMcpSession();
  const events: number[] = [];
  const a = session.enqueue(async () => {
    await Promise.resolve();
    events.push(1);
    throw new Error('first');
  });
  const b = session.enqueue(async () => events.push(2));
  await expect(a).rejects.toThrow('first');
  await b;
  expect(events).toEqual([1, 2]);
});
test('close invalidates queued work', async () => {
  const session = new HeroMcpSession();
  const pending = session.enqueue(async () => 1);
  await session.close();
  await expect(pending).rejects.toThrow('closed');
});

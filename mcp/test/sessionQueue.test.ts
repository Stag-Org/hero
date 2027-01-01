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

test('an old browser startup cannot erase the replacement after close', async () => {
  let resolve!: (id: string) => void;
  const first = {
    sessionId: new Promise<string>(r => {
      resolve = r;
    }),
    close: vi.fn().mockResolvedValue(undefined),
  };
  const next = { sessionId: Promise.resolve('new'), close: vi.fn().mockResolvedValue(undefined) };
  const createHero = vi.fn().mockReturnValueOnce(first).mockReturnValue(next);
  const session = new HeroMcpSession({ createHero });
  const pending = session.getHero();
  await session.close();
  expect(await session.getHero()).toBe(next);
  resolve('retired');
  await expect(pending).rejects.toThrow('closed');
  expect(first.close).toHaveBeenCalledOnce();
  expect(await session.getHero()).toBe(next);
  expect(createHero).toHaveBeenCalledTimes(2);
  await session.close();
});

import HeroMcpSession from '../lib/HeroMcpSession';
test('MCP owns shutdown even if the incoming options ask to keep a console session alive', async () => {
  const heroOptions = { sessionKeepAlive: true };
  const close = vi.fn(async () => {});
  const createHero = vi.fn((_options: any) => ({ sessionId: Promise.resolve('s'), close }) as any);
  const session = new HeroMcpSession({ heroOptions, createHero });
  await session.getHero();
  await session.close();
  expect(createHero.mock.calls[0][0].sessionKeepAlive).toBe(false);
  expect(heroOptions.sessionKeepAlive).toBe(true);
  expect(close).toHaveBeenCalledOnce();
});

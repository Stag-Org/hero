import { Helpers } from '@stag-org/hero-testing/index';
import Core from '../index';

afterEach(Helpers.afterEach);
afterAll(Helpers.afterAll);

// admission, cancellation and release, with room for one session
async function startCoreWithOneSlot(): Promise<Core> {
  const core = new Core({ maxConcurrentClientCount: 1, disableSessionPersistence: true });
  Helpers.onClose(core.close);
  await core.start();
  return core;
}

async function within<T>(promise: Promise<T>, millis: number): Promise<T | 'still waiting'> {
  let timeout: NodeJS.Timeout | undefined;
  const expired = new Promise<'still waiting'>(resolve => {
    timeout = setTimeout(() => resolve('still waiting'), millis);
  });
  return await Promise.race([promise, expired]).finally(() => clearTimeout(timeout));
}

describe('session lifecycle with one session slot', () => {
  it('counts a browserless session against the session limit, without a browser slot (#190)', async () => {
    const core = await startCoreWithOneSlot();
    const first = core.addConnection();
    const second = core.addConnection();
    Helpers.onClose(() => first.disconnect());
    Helpers.onClose(() => second.disconnect());

    await expect(first.createSession({ mode: 'browserless' })).resolves.toHaveProperty(
      'sessionId',
    );
    const secondSession = second.createSession({ mode: 'browserless' });
    await expect(within(secondSession, 500)).resolves.toBe('still waiting');
    expect(core.pool.activeAgentsCount).toBe(1);

    await first.disconnect();
    await expect(within(secondSession, 10e3)).resolves.toHaveProperty('sessionId');
    expect(core.pool.activeAgentsCount).toBe(1);
    expect(core.pool.browsersById.size).toBe(0);

    await second.disconnect();
    expect(core.pool.activeAgentsCount).toBe(0);
  });
});

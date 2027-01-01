import { Helpers } from '@stag-org/hero-testing';
import Core, { Session } from '../index';
afterEach(Helpers.afterEach);
afterAll(Helpers.afterAll);

test('a failed creation does not disable idle disconnect', async () => {
  const core = new Core({ disableSessionPersistence: true });
  Helpers.onClose(core.close);
  core.clearIdleConnectionsAfterMillis = 40;
  const connection = core.addConnection();
  const { sessionId } = await connection.createSession({ mode: 'browserless' });
  await Session.get(sessionId)!.close(true);
  await expect(connection.createSession({ sessionId: 'bad' })).rejects.toThrow();
  await vi.waitFor(() => expect(core.connections.has(connection)).toBe(false), { timeout: 750 });
});

test('disconnect releases an admission waiter while another connection holds the slot', async () => {
  const core = new Core({ maxConcurrentClientCount: 1, disableSessionPersistence: true });
  Helpers.onClose(core.close);
  const first = core.addConnection();
  const second = core.addConnection();
  await first.createSession({ mode: 'browserless' });
  const queued = second.createSession({ sessionId: 'pending-admission', mode: 'browserless' }).then(
    () => false,
    () => true,
  );
  await vi.waitFor(() => expect(core.pool.agentsById.size).toBe(2));
  await second.disconnect();
  try {
    await vi.waitFor(() => expect(core.pool.agentsById.size).toBe(1), { timeout: 750 });
    expect(await queued).toBe(true);
    expect(Session.get('pending-admission') === undefined).toBe(true);
    expect(core.pool.activeAgentsCount).toBe(1);
  } finally {
    await first.disconnect();
    await queued;
  }
});

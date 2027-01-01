import Resolvable from '@stag-org/commons/lib/Resolvable';
import { Helpers } from '@stag-org/hero-testing/index';
import Core, { Session } from '../index';

afterEach(Helpers.afterEach);
afterAll(Helpers.afterAll);

async function hold(phase: 'will-close' | 'closed') {
  const core = new Core({ disableSessionPersistence: true });
  Helpers.onClose(core.close);
  await core.start();
  const connection = core.addConnection();
  const { sessionId } = await connection.createSession({ mode: 'browserless' });
  const session = Session.get(sessionId)!;
  const entered = new Resolvable<void>();
  const release = new Resolvable<void>();
  session.once(phase, event => {
    event.waitForPromise = release.promise;
    entered.resolve();
  });
  const closing = session.close(true);
  await entered.promise;
  return { session, connection, release, closing };
}
for (const phase of ['will-close', 'closed'] as const) {
  test(`disconnect waits for finalization during ${phase}`, async () => {
    const { session, connection, release, closing } = await hold(phase);
    let done = false;
    const disconnecting = connection.disconnect().then(() => {
      done = true;
    });
    try {
      await new Promise(resolve => setImmediate(resolve));
      expect(done).toBe(false);
    } finally {
      release.resolve();
      await Promise.all([closing, disconnecting]);
    }
    expect(Session.get(session.id)).toBeUndefined();
  });
}
test('a second close joins pending teardown', async () => {
  const { session, release, closing } = await hold('will-close');
  let done = false;
  const again = session.close(true).then(() => {
    done = true;
  });
  try {
    await new Promise(resolve => setImmediate(resolve));
    expect(done).toBe(false);
  } finally {
    release.resolve();
    await Promise.all([closing, again]);
  }
});
test('a session in teardown cannot be resumed', async () => {
  const { session, connection, release, closing } = await hold('will-close');
  try {
    await expect(
      connection.createSession({ resumeSessionId: session.id }).then(() => true),
    ).rejects.toThrow(/closing/i);
  } finally {
    release.resolve();
    await closing;
  }
});

test('the close operation remains joinable while the registry flushes', async () => {
  const core = new Core({ disableSessionPersistence: true });
  Helpers.onClose(core.close);
  await core.start();
  const connection = core.addConnection();
  const { sessionId } = await connection.createSession({ mode: 'browserless' });
  const session = Session.get(sessionId)!;
  const entered = new Resolvable<void>();
  const release = new Resolvable<void>();
  const original = core.sessionRegistry.close.bind(core.sessionRegistry);
  const spy = vi.spyOn(core.sessionRegistry, 'close').mockImplementationOnce(async (...args) => {
    entered.resolve();
    await release.promise;
    return original(...args);
  });
  const closing = session.close(true);
  await entered.promise;
  let done = false;
  const again = session.close(true).then(() => {
    done = true;
  });
  try {
    await new Promise(resolve => setImmediate(resolve));
    expect(done).toBe(false);
  } finally {
    release.resolve();
    await Promise.all([closing, again]);
    spy.mockRestore();
  }
});

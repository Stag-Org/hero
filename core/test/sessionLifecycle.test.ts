import Resolvable from '@stag-org/commons/lib/Resolvable';
import { Helpers } from '@stag-org/hero-testing/index';
import Core, { Session } from '../index';

afterEach(Helpers.afterEach);
afterEach(() => vi.restoreAllMocks());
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

    await expect(first.createSession({ mode: 'browserless' })).resolves.toHaveProperty('sessionId');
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

  it('rolls back a session whose directory is refused, so its id can be used again (#187)', async () => {
    const core = await startCoreWithOneSlot();
    const connection = core.addConnection();
    Helpers.onClose(() => connection.disconnect());

    await expect(
      connection.createSession({ sessionId: 'rollback-directory', sessionDbDirectory: '../..' }),
    ).rejects.toThrow("must be inside Core's data directory");
    expect(Session.get('rollback-directory')?.id).toBeUndefined();
    await expect(
      connection.createSession({ sessionId: 'rollback-directory', mode: 'browserless' }),
    ).resolves.toHaveProperty('sessionId', 'rollback-directory');
  });

  it('rolls back a session whose browser fails to launch, so its id can be used again (#187)', async () => {
    const core = await startCoreWithOneSlot();
    const connection = core.addConnection();
    Helpers.onClose(() => connection.disconnect());
    const logSubscriptions = global.UlxSubscriptions.size;

    vi.spyOn(core.pool, 'getBrowser').mockRejectedValueOnce(
      new Error('Simulated browser launch failure'),
    );
    await expect(connection.createSession({ sessionId: 'rollback-launch' })).rejects.toThrow(
      'Simulated browser launch failure',
    );
    expect(Session.get('rollback-launch')?.id).toBeUndefined();
    expect(global.UlxSubscriptions.size).toBe(logSubscriptions);
    expect(core.pool.activeAgentsCount).toBe(0);
    expect(core.pool.agentsById.size).toBe(0);

    await expect(
      connection.createSession({ sessionId: 'rollback-launch', mode: 'browserless' }),
    ).resolves.toHaveProperty('sessionId', 'rollback-launch');
  });

  it('releases the slot of a session whose first tab fails after the browser opens (#187)', async () => {
    const core = await startCoreWithOneSlot();
    const first = core.addConnection();
    const second = core.addConnection();
    Helpers.onClose(() => first.disconnect());
    Helpers.onClose(() => second.disconnect());

    vi.spyOn(Session.prototype, 'createTab').mockRejectedValueOnce(
      new Error('Simulated createTab failure'),
    );
    await expect(first.createSession({ sessionId: 'rollback-tab' })).rejects.toThrow(
      'Simulated createTab failure',
    );

    // no cleanup by the test or the first client: the second client must get the only slot
    await expect(within(second.createSession(), 20e3)).resolves.toHaveProperty('tabId');
    expect(Session.get('rollback-tab')?.id).toBeUndefined();
    expect(core.pool.activeAgentsCount).toBe(1);
  });

  it('closes a session whose client disconnected while it was created (#185)', async () => {
    const core = await startCoreWithOneSlot();
    const first = core.addConnection();
    const second = core.addConnection();
    Helpers.onClose(() => first.disconnect());
    Helpers.onClose(() => second.disconnect());

    // hold the first session after its browser and first tab are open
    const tabCreated = new Resolvable<void>();
    const resume = new Resolvable<void>();
    Helpers.onClose(() => resume.resolve());
    const createTab = Session.prototype.createTab;
    vi.spyOn(Session.prototype, 'createTab').mockImplementationOnce(async function (this: Session) {
      const tab = await createTab.call(this);
      tabCreated.resolve();
      await resume.promise;
      return tab;
    });
    const creating = first.createSession({ sessionId: 'late-session' }).then(
      () => 'created',
      (error: Error) => error.message,
    );
    await tabCreated.promise;
    await first.disconnect();
    resume.resolve();

    // no cleanup by the test or the first client: the second client must get the only slot
    await expect(within(second.createSession(), 20e3)).resolves.toHaveProperty('tabId');
    await expect(creating).resolves.toBe('Connection closed');
    expect(Session.get('late-session')?.id).toBeUndefined();
    expect(core.pool.activeAgentsCount).toBe(1);
  });
});

describe('a session that fails while it is built', () => {
  it('releases its id, logs and pool slot, so the id can be used again', async () => {
    const core = await startCoreWithOneSlot();
    const connection = core.addConnection();
    Helpers.onClose(() => connection.disconnect());

    // no browser matches this user agent selector, so the session fails once its id is taken
    await expect(
      connection.createSession({ sessionId: 'rollback-build', userAgent: '~ chrome = 1' }),
    ).rejects.toThrow();
    expect(Session.get('rollback-build')).toBeUndefined();
    expect(core.pool.activeAgentsCount).toBe(0);

    await expect(
      connection.createSession({ sessionId: 'rollback-build', mode: 'browserless' }),
    ).resolves.toHaveProperty('sessionId', 'rollback-build');
  });
});

test('Core registers only successful constructions', () => {
  const before = [...Core.instances];
  expect(() => new Core({ dataDir: '' })).toThrow('dataDir');
  expect(Core.instances).toEqual(before);
});

test('paused sessions settle blocked commands and close despite rejected hooks', async () => {
  const core = await startCoreWithOneSlot();
  const connection = core.addConnection();
  const { sessionId } = await connection.createSession({ mode: 'browserless' });
  const session = Session.get(sessionId)!;
  const failure = new Error('hook failed');
  session.on('will-close', event => {
    event.waitForPromise = Promise.reject(failure);
  });
  await session.pauseCommands();
  const blocked = expect(session.getTabs()).rejects.toThrow('Session closing');
  await session.flush();
  await expect(session.close(true)).rejects.toThrow('hook failed');
  await blocked;
  expect(Session.get(sessionId)).toBeUndefined();
  expect(core.pool.activeAgentsCount).toBe(0);
});

test('closing Core finalizes directly created sessions and refuses reuse', async () => {
  const core = await startCoreWithOneSlot();
  const { session } = await Session.create(
    { mode: 'browserless', sessionPersistence: false },
    core,
  );
  const id = session.id;
  expect(Session.get(id)).toBe(session);
  await core.close();
  expect(Session.get(id)).toBeUndefined();
  await expect(core.start()).rejects.toThrow(/closed Core/);
  expect(() => core.addConnection()).toThrow(/closed Core/);
});

test('static startup waits for an existing Core and drops a failed instance', async () => {
  const core = new Core({ disableSessionPersistence: true });
  Helpers.onClose(core.close);
  const startup = new Resolvable<void>();
  vi.spyOn(core.pool, 'start').mockReturnValue(startup.promise);
  const first = Core.start();
  const second = Core.start();
  startup.reject(new Error('pool not ready'), true);
  await expect(first).rejects.toThrow('pool not ready');
  await expect(second).rejects.toThrow('pool not ready');
  expect(Core.instances).not.toContain(core);
});

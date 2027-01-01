import { Helpers } from '@stag-org/hero-testing';
import Core, { Session } from '../index';

afterEach(Helpers.afterEach);
afterEach(() => vi.restoreAllMocks());
afterAll(Helpers.afterAll);

async function setup() {
  const core = new Core({ disableSessionPersistence: true });
  Helpers.onClose(core.close);
  await core.start();
  const connection = core.addConnection();
  const { sessionId } = await connection.createSession({ mode: 'browserless' });
  const session = Session.get(sessionId)!;
  return { session, connection, core };
}

test('a missing tab cannot create a session event target', async () => {
  const { session, connection } = await setup();
  const events = (connection as any).sessionIdToRemoteEvents.get(session.id);
  expect(events.getEventTarget({ sessionId: session.id, tabId: 55 }) === undefined).toBe(true);
  expect(events.remoteTargets.size).toBe(0);
  expect(events.getEventTarget({ sessionId: session.id })).toBeDefined();
});
test('ordinary commands do not allocate event targets', async () => {
  const { session, connection } = await setup();
  const events = (connection as any).sessionIdToRemoteEvents.get(session.id);
  const tab = {
    getFrameEnvironment: () => undefined,
    isAllowedCommand: () => true,
    getUrl: async () => 'local',
  };
  session.tabsById.set(55, tab as any);
  try {
    expect(
      await (connection as any).executeCommand(
        'Tab.getUrl',
        [],
        { sessionId: session.id, tabId: 55 },
        undefined,
      ),
    ).toBe('local');
    expect(events.remoteTargets.size).toBe(0);
  } finally {
    session.tabsById.delete(55);
  }
});
for (const reason of [null, undefined]) {
  test(`reply once to a command rejecting with ${reason}`, async () => {
    const { connection } = await setup();
    vi.spyOn(connection as any, 'executeCommand').mockRejectedValueOnce(reason);
    const send = vi.spyOn(connection.transport, 'send').mockResolvedValue(undefined);
    await connection.handleRequest({
      command: 'Tab.runPluginCommand',
      args: [],
      messageId: 'one',
    } as any);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ responseId: 'one', data: expect.any(Error) }),
    );
  });
}

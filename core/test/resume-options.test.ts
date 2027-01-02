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

test('undefined client fields leave the running mode intact', async () => {
  const { connection, session } = await setup();
  const result = await connection.createSession({ resumeSessionId: session.id, mode: undefined });
  expect(result.sessionId).toBe(session.id);
  expect(session.mode).toBe('browserless');
});
test('live boolean strings follow the new session convention', async () => {
  const { connection, session } = await setup();
  await connection.createSession({
    resumeSessionId: session.id,
    sessionKeepAlive: 'false',
    pageConsole: 'TRUE',
    pageErrors: 'true',
  } as any);
  expect(session.options.sessionKeepAlive).toBe(false);
  expect(session.options.pageConsole).toBe(true);
  expect(session.options.pageErrors).toBe(true);
});
test('explicit restart settings take precedence over the saved defaults', async () => {
  const record = {
    createSessionOptions: {
      sessionId: 'stored-session',
      sessionKeepAlive: true,
      upstreamProxyUrl: 'http://old.test',
      dependencyMap: {},
      mode: 'browserless',
    },
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
  };
  const core = {
    sessionRegistry: {
      defaultDir: process.cwd(),
      get: async () => ({ session: { get: () => record } }),
    },
  } as any;
  const options = {
    sessionId: 'resumed-session',
    mode: undefined,
    locale: 'fr-FR',
    upstreamProxyUrl: 'http://new.test',
    sessionKeepAlive: false,
    dependencyMap: { plugin: ['Core'] },
  };
  const restored = await Session.restoreOptionsFromSessionRecord(options, 'stored-session', core);
  expect(restored).toMatchObject({
    ...options,
    mode: 'browserless',
    sessionId: 'resumed-session',
    locale: 'fr-FR',
    sessionKeepAlive: false,
    upstreamProxyUrl: 'http://new.test',
    dependencyMap: { plugin: ['Core'] },
    timezoneId: 'Europe/Berlin',
  });
  expect(
    (await Session.restoreOptionsFromSessionRecord({}, 'stored-session', core)).sessionId,
  ).toBeUndefined();
});
